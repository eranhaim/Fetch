import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { config } from "../config.ts";
import { Account } from "../models/account.ts";
import { Session } from "../models/session.ts";
import { User } from "../models/user.ts";
import { HttpError } from "./errors.ts";

// ── Passwords (scrypt, OWASP parameters: N=2^15, r=8, p=3) ────────────

const SCRYPT = { N: 2 ** 15, r: 8, p: 3, maxmem: 96 * 1024 * 1024 } as const;
const KEY_LENGTH = 64;

function scryptAsync(password: string, salt: Buffer, keyLength: number, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, keyLength, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT);
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, n, r, p, saltB64, keyB64] = stored.split("$");
  if (algorithm !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scryptAsync(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Used when the user does not exist, so that the response time does not show it. */
let dummyHash: string | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= await hashPassword("dummy-password-for-timing");
  await verifyPassword(password, dummyHash);
}

// ── Sessions ──────────────────────────────────────────────────────────

export const SESSION_COOKIE = "fetch_session";
const SESSION_DAYS = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(
  request: FastifyRequest,
  reply: FastifyReply,
  user: { _id: Types.ObjectId; accountId: Types.ObjectId },
  options: { impersonatedBy?: string } = {},
): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await Session.create({
    tokenHash: hashToken(token),
    userId: user._id,
    accountId: user.accountId,
    expiresAt,
    userAgent: String(request.headers["user-agent"] ?? "").slice(0, 300),
    ip: request.ip,
    impersonatedBy: options.impersonatedBy ?? null,
  });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = request.cookies[SESSION_COOKIE];
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

export interface AuthContext {
  userId: Types.ObjectId;
  accountId: Types.ObjectId;
  role: "owner" | "member" | "admin";
  /** The Fetch admin who entered this account; null for the business itself. */
  managedBy: string | null;
}

/** preHandler hook: loads the session and the user, or answers 401. */
export async function requireAuth(request: FastifyRequest): Promise<void> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) throw new HttpError(401, "נדרשת התחברות");
  const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } })
    .select({ userId: 1, impersonatedBy: 1 })
    .lean();
  if (!session) throw new HttpError(401, "פג תוקף ההתחברות. נא להתחבר מחדש.");
  const user = await User.findById(session.userId).select({ accountId: 1, role: 1 }).lean();
  if (!user) throw new HttpError(401, "נדרשת התחברות");
  const active = await Account.exists({ _id: user.accountId, status: "active" });
  if (!active) throw new HttpError(403, "החשבון מושהה. נא לפנות לתמיכה.");
  request.auth = {
    userId: user._id,
    accountId: user.accountId,
    role: user.role as AuthContext["role"],
    managedBy: session.impersonatedBy ?? null,
  };
}

/** The auth context of a route that uses requireAuth. */
export function auth(request: FastifyRequest): AuthContext {
  if (!request.auth) throw new HttpError(401, "נדרשת התחברות");
  return request.auth;
}

/** Suppliers and business details are managed only by the Fetch team (inside an account they entered). */
export function requireTeam(request: FastifyRequest): AuthContext {
  const ctx = auth(request);
  if (!ctx.managedBy) throw new HttpError(403, "רק צוות Fetch יכול לשנות את זה. פנו אלינו ונעדכן.");
  return ctx;
}
