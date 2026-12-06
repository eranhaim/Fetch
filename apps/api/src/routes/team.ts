import { employeeCreateSchema, objectId } from "@fetch/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { auth, hashPassword } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Session } from "../models/session.ts";
import { User } from "../models/user.ts";

/** Only the owner (or the Fetch team inside the account) manages employees. */
function owner(request: FastifyRequest) {
  const ctx = auth(request);
  if (ctx.role === "member" && !ctx.managedBy) throw new HttpError(403, "רק בעל העסק מנהל עובדים");
  return ctx;
}

/** Employees (partners: "the owner connects his employees himself"). Employees order; the owner approves. */
export async function teamRoutes(app: FastifyInstance) {
  app.get("/api/team", async (request) => {
    const { accountId } = auth(request);
    const users = await User.find({ accountId }).select({ name: 1, email: 1, phone: 1, role: 1, lastLoginAt: 1 }).sort({ createdAt: 1 }).lean();
    return { users: toClient(users) };
  });

  app.post("/api/team", async (request, reply) => {
    const { accountId } = owner(request);
    const input = employeeCreateSchema.parse(request.body);
    const email = input.email || `${input.phone}@staff.fetch`;
    if (await User.exists({ $or: [{ phone: input.phone }, { email }] })) throw new HttpError(409, "כבר קיים משתמש עם הטלפון או האימייל האלה");
    const user = await User.create({ accountId, name: input.name, phone: input.phone, email, passwordHash: await hashPassword(input.password), role: "member" });
    return reply.status(201).send({ user: toClient({ _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role }) });
  });

  app.delete("/api/team/:id", async (request, reply) => {
    const { accountId } = owner(request);
    const { id } = z.object({ id: objectId }).parse(request.params);
    const removed = await User.findOneAndDelete({ _id: id, accountId, role: "member" }).lean();
    if (!removed) throw notFound("העובד");
    await Session.deleteMany({ userId: removed._id });
    return reply.status(204).send();
  });
}
