import { loginSchema, normalizePhone, registerSchema } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import {
  auth,
  burnPasswordCheck,
  endSession,
  hashPassword,
  requireAuth,
  startSession,
  verifyPassword,
} from "../lib/auth.ts";
import { HttpError } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Account } from "../models/account.ts";
import { User } from "../models/user.ts";

const authRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

function publicUser(user: { _id: unknown; accountId: unknown; name: string; email: string; phone: string; role: string }) {
  return toClient({
    _id: user._id,
    accountId: String(user.accountId),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
  });
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/register", { config: authRateLimit }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    const taken = await User.exists({ $or: [{ email: input.email }, { phone: input.phone }] });
    if (taken) throw new HttpError(409, "כבר קיים משתמש עם האימייל או הטלפון האלה");

    const account = await Account.create({
      businessName: input.businessName,
      ownerName: input.ownerName,
      businessType: input.businessType,
      phone: input.phone,
      email: input.email,
      deliveryAddress: input.deliveryAddress,
      taxId: input.taxId,
    });
    const user = await User.create({
      accountId: account._id,
      name: input.ownerName,
      email: input.email,
      phone: input.phone,
      passwordHash: await hashPassword(input.password),
      role: "owner",
      lastLoginAt: new Date(),
    });
    await startSession(request, reply, user);
    return reply.status(201).send({ user: publicUser(user), account: toClient(account.toObject()), managedBy: null });
  });

  app.post("/api/auth/login", { config: authRateLimit }, async (request, reply) => {
    const { identifier, password } = loginSchema.parse(request.body);
    const query = identifier.includes("@")
      ? { email: identifier.toLowerCase() }
      : { phone: normalizePhone(identifier) ?? "-" };
    const user = await User.findOne(query).lean();
    if (!user) {
      await burnPasswordCheck(password);
      throw new HttpError(401, "פרטי ההתחברות שגויים");
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, "פרטי ההתחברות שגויים");
    }
    const account = await Account.findById(user.accountId).lean();
    if (!account || account.status !== "active") throw new HttpError(403, "החשבון מושהה. נא לפנות לתמיכה.");

    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    await startSession(request, reply, user);
    return { user: publicUser(user), account: toClient(account), managedBy: null };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    await endSession(request, reply);
    return reply.status(204).send();
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (request) => {
    const ctx = auth(request);
    const [user, account] = await Promise.all([
      User.findById(ctx.userId).lean(),
      Account.findById(ctx.accountId).lean(),
    ]);
    if (!user || !account) throw new HttpError(401, "נדרשת התחברות");
    return { user: publicUser(user), account: toClient(account), managedBy: ctx.managedBy };
  });
}
