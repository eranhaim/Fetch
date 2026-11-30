import { accountUpdateSchema } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { auth, requireTeam } from "../lib/auth.ts";
import { notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Account } from "../models/account.ts";

export async function accountRoutes(app: FastifyInstance) {
  app.get("/api/account", async (request) => {
    const account = await Account.findById(auth(request).accountId).lean();
    if (!account) throw notFound("החשבון");
    return { account: toClient(account) };
  });

  app.patch("/api/account", async (request) => {
    const { accountId } = requireTeam(request);
    const input = accountUpdateSchema.parse(request.body);
    const account = await Account.findByIdAndUpdate(
      accountId,
      { $set: input },
      { returnDocument: "after", runValidators: true },
    ).lean();
    if (!account) throw notFound("החשבון");
    return { account: toClient(account) };
  });
}
