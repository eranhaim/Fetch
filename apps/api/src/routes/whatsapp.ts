import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.ts";
import { requireAdmin } from "../lib/adminAuth.ts";
import { requireAuth } from "../lib/auth.ts";
import { HttpError } from "../lib/errors.ts";
import { botLogout, botNewQr, botProvider, botStatus, handleIncoming } from "../lib/whatsapp.ts";
import { Outbox } from "../models/outbox.ts";

function checkSecret(request: FastifyRequest) {
  const given = String(request.headers["x-fetch-secret"] ?? "");
  const expected = config.WHATSAPP_SECRET ?? "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!expected || !timingSafeEqual(a, b)) throw new HttpError(401, "unauthorized");
}

const eventSchema = z.object({
  type: z.literal("message"),
  from: z.string().min(5).max(40),
  text: z.string().max(4000),
  quotedId: z.string().max(200).optional(),
});

export async function whatsappRoutes(app: FastifyInstance) {
  /** Events from the Python bot service (internal network, shared secret). */
  app.post("/api/internal/whatsapp/events", async (request) => {
    checkSecret(request);
    const event = eventSchema.parse(request.body);
    await handleIncoming(event);
    return { ok: true };
  });

  /** For the business app: is the automatic sending working? */
  app.get("/api/system/status", { preHandler: requireAuth }, async () => {
    const status = await botStatus();
    return { whatsapp: status.state };
  });

  // ── Admin: link the Fetch bot number by QR and watch the queue ──
  await app.register(async (admin) => {
    admin.addHook("preHandler", requireAdmin);

    admin.get("/api/admin/whatsapp", async () => {
      const [status, pending, failed, sentToday] = await Promise.all([
        botStatus(true),
        Outbox.countDocuments({ status: { $in: ["pending", "sending"] } }),
        Outbox.countDocuments({ status: "failed" }),
        Outbox.countDocuments({ status: "sent", updatedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }),
      ]);
      const recentFailures = await Outbox.find({ status: "failed" }).sort({ updatedAt: -1 }).limit(10).select({ to: 1, kind: 1, lastError: 1, updatedAt: 1 }).lean();
      return {
        status,
        queue: { pending, failed, sentToday },
        recentFailures: recentFailures.map((f) => ({ id: f._id.toString(), to: f.to, kind: f.kind, error: f.lastError, at: f.updatedAt })),
        configured: botProvider() !== "none",
        provider: botProvider(),
      };
    });

    admin.post("/api/admin/whatsapp/logout", async () => {
      await botLogout();
      return { ok: true };
    });

    admin.post("/api/admin/whatsapp/new-qr", async () => {
      await botNewQr();
      return { ok: true };
    });

    admin.post("/api/admin/whatsapp/retry-failed", async () => {
      const result = await Outbox.updateMany({ status: "failed" }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date() } });
      return { retried: result.modifiedCount };
    });
  });
}
