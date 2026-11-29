import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Types } from "mongoose";
import { config } from "../config.ts";
import { AdminSession, AuditLog } from "../models/admin.ts";
import { HttpError } from "./errors.ts";

export const ADMIN_COOKIE = "fetch_admin";
const ADMIN_SESSION_HOURS = 12;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Constant-time compare with the ADMIN_PASSWORD from the environment. */
export function isRootPassword(password: string): boolean {
  if (!config.ADMIN_PASSWORD) return false;
  const a = createHash("sha256").update(password).digest();
  const b = createHash("sha256").update(config.ADMIN_PASSWORD).digest();
  return timingSafeEqual(a, b);
}

export interface AdminContext {
  adminId: Types.ObjectId | null;
  name: string;
}

export async function startAdminSession(reply: FastifyReply, admin: AdminContext): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_HOURS * 60 * 60 * 1000);
  await AdminSession.create({ tokenHash: hashToken(token), adminId: admin.adminId, name: admin.name, expiresAt });
  reply.setCookie(ADMIN_COOKIE, token, { httpOnly: true, secure: config.isProd, sameSite: "strict", path: "/api/admin", expires: expiresAt });
}

export async function endAdminSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = request.cookies[ADMIN_COOKIE];
  if (token) await AdminSession.deleteOne({ tokenHash: hashToken(token) });
  reply.clearCookie(ADMIN_COOKIE, { path: "/api/admin" });
}

export async function requireAdmin(request: FastifyRequest): Promise<void> {
  const token = request.cookies[ADMIN_COOKIE];
  if (!token) throw new HttpError(401, "נדרשת התחברות מנהל");
  const session = await AdminSession.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } }).lean();
  if (!session) throw new HttpError(401, "פג תוקף ההתחברות. נא להתחבר מחדש.");
  request.admin = { adminId: session.adminId ?? null, name: session.name };
}

export function admin(request: FastifyRequest): AdminContext {
  if (!request.admin) throw new HttpError(401, "נדרשת התחברות מנהל");
  return request.admin;
}

export async function audit(request: FastifyRequest, action: string, target: { type?: string; id?: string; details?: string } = {}) {
  const ctx = admin(request);
  await AuditLog.create({
    adminId: ctx.adminId,
    adminName: ctx.name,
    action,
    targetType: target.type ?? "",
    targetId: target.id ?? "",
    details: target.details ?? "",
    ip: request.ip,
  });
}
