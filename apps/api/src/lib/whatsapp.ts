import { isApprovalText, normalizePhone, type SupplierOrderStatus } from "@fetch/shared";
import type { FastifyBaseLogger } from "fastify";
import { Types } from "mongoose";
import { config } from "../config.ts";
import { Order } from "../models/order.ts";
import { Outbox } from "../models/outbox.ts";
import { Supplier } from "../models/supplier.ts";
import { HttpError } from "./errors.ts";

/**
 * The Fetch WhatsApp bot: one number, linked by QR code, run by the Python service in apps/whatsapp.
 * The API never waits for WhatsApp: messages go to the outbox, and this worker sends them.
 */

export type BotState = "connected" | "disconnected" | "qr" | "unavailable";
export interface BotStatus {
  state: BotState;
  qr?: string;
  phone?: string;
}

const enabled = () => Boolean(config.WHATSAPP_SERVICE_URL && config.WHATSAPP_SECRET);

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${config.WHATSAPP_SERVICE_URL}${path}`, {
    ...init,
    headers: { "content-type": "application/json", "x-fetch-secret": config.WHATSAPP_SECRET ?? "", ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `WhatsApp service ${response.status}`);
  return data;
}

let cachedStatus: { at: number; value: BotStatus } | null = null;

export async function botStatus(fresh = false): Promise<BotStatus> {
  if (!enabled()) return { state: "unavailable" };
  if (!fresh && cachedStatus && Date.now() - cachedStatus.at < 5_000) return cachedStatus.value;
  try {
    const value = await call<BotStatus>("/status");
    cachedStatus = { at: Date.now(), value };
    return value;
  } catch {
    const value: BotStatus = { state: "unavailable" };
    cachedStatus = { at: Date.now(), value };
    return value;
  }
}

export async function botLogout(): Promise<void> {
  await call("/logout", { method: "POST" });
  cachedStatus = null;
}

async function sendText(to: string, text: string): Promise<string> {
  const { id } = await call<{ id: string }>("/send", { method: "POST", body: JSON.stringify({ to, text }) });
  return id;
}

// ── Outbox worker ─────────────────────────────────────────────────────

const MAX_ATTEMPTS = 5;
let log: FastifyBaseLogger | null = null;
let busy = false;

async function setSupplierStatus(orderId: Types.ObjectId, supplierId: Types.ObjectId, status: SupplierOrderStatus, extra: Record<string, unknown> = {}, push: Record<string, unknown> = {}) {
  const now = new Date();
  await Order.updateOne(
    { _id: orderId, "supplierOrders.supplierId": supplierId },
    {
      $set: { "supplierOrders.$.status": status, ...extra },
      $push: { "supplierOrders.$.statusHistory": { status, at: now, note: "" }, ...push },
    },
  );
}

async function tick(): Promise<void> {
  if (busy || !enabled()) return;
  busy = true;
  try {
    const status = await botStatus();
    if (status.state !== "connected") return;
    for (let i = 0; i < 10; i++) {
      const job = await Outbox.findOneAndUpdate(
        { status: "pending", nextAttemptAt: { $lte: new Date() } },
        { $set: { status: "sending" } },
        { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
      ).lean();
      if (!job) break;
      try {
        const messageId = await sendText(job.to, job.text);
        await Outbox.updateOne({ _id: job._id }, { $set: { status: "sent", messageId }, $inc: { attempts: 1 } });
        if (job.orderId && job.supplierId) {
          if (job.kind === "order") {
            await setSupplierStatus(job.orderId, job.supplierId, "awaiting_confirmation", { "supplierOrders.$.sentAt": new Date(), "supplierOrders.$.lastError": "" }, { "supplierOrders.$.messageIds": messageId });
          } else if (job.kind === "update") {
            await Order.updateOne({ _id: job.orderId, "supplierOrders.supplierId": job.supplierId }, { $push: { "supplierOrders.$.messageIds": messageId } });
          }
        }
        // Space out messages like a person would.
        await new Promise((r) => setTimeout(r, 1_500 + Math.random() * 1_500));
      } catch (error) {
        const attempts = job.attempts + 1;
        const failed = attempts >= MAX_ATTEMPTS;
        const message = error instanceof Error ? error.message : String(error);
        await Outbox.updateOne(
          { _id: job._id },
          { $set: { status: failed ? "failed" : "pending", attempts, lastError: message, nextAttemptAt: new Date(Date.now() + 30_000 * 2 ** attempts) } },
        );
        if (failed && job.kind === "order" && job.orderId && job.supplierId) {
          await setSupplierStatus(job.orderId, job.supplierId, "failed", { "supplierOrders.$.lastError": message });
        }
        log?.warn({ err: error, outboxId: job._id.toString() }, "WhatsApp send failed");
      }
    }
  } finally {
    busy = false;
  }
}

export function startOutboxWorker(logger: FastifyBaseLogger): () => void {
  log = logger;
  // A job that was "sending" when the server stopped goes back to the queue.
  void Outbox.updateMany({ status: "sending" }, { $set: { status: "pending" } }).catch(() => undefined);
  const timer = setInterval(() => void tick().catch((e) => log?.error(e)), 4_000);
  return () => clearInterval(timer);
}

/** Sends a failed order part again (admin or owner). */
export async function retryOrderSends(orderId: Types.ObjectId, supplierId: Types.ObjectId): Promise<void> {
  const retried = await Outbox.updateMany({ orderId, supplierId, kind: "order", status: "failed" }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date() } });
  const waiting = await Outbox.exists({ orderId, supplierId, kind: "order", status: { $in: ["pending", "sending"] } });
  if (retried.modifiedCount === 0 && !waiting) {
    // No message was queued (for example the supplier had no phone): queue it now with the current phone.
    const order = await Order.findById(orderId).select({ accountId: 1, supplierOrders: 1 }).lean();
    const part = order?.supplierOrders.find((s) => s.supplierId.equals(supplierId));
    const supplier = await Supplier.findById(supplierId).select({ whatsappPhone: 1 }).lean();
    if (!order || !part || !supplier?.whatsappPhone) throw new HttpError(409, "לספק אין מספר וואטסאפ. צוות Fetch יוסיף אותו.");
    await Order.updateOne({ _id: orderId, "supplierOrders.supplierId": supplierId }, { $set: { "supplierOrders.$.whatsappPhone": supplier.whatsappPhone } });
    await Outbox.create({ accountId: order.accountId, orderId, supplierId, kind: "order", to: supplier.whatsappPhone, text: part.messageText });
  }
  await setSupplierStatus(orderId, supplierId, "pending_send");
}

// ── Incoming messages from suppliers ──────────────────────────────────

const OPEN: SupplierOrderStatus[] = ["sent", "received", "awaiting_confirmation"];

/**
 * A supplier wrote to the bot. One number serves many businesses, so the reply is matched to an order by:
 * 1. a WhatsApp reply (quote) to an order message, 2. the order number in the text, 3. the only open order of this supplier.
 */
export async function handleIncoming(message: { from: string; text: string; quotedId?: string }): Promise<void> {
  const from = normalizePhone(message.from) ?? message.from;
  const since = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
  const orders = await Order.find({ createdAt: { $gte: since }, supplierOrders: { $elemMatch: { whatsappPhone: from } } })
    .select({ number: 1, businessName: 1, accountId: 1, supplierOrders: 1 })
    .sort({ createdAt: -1 })
    .lean();
  const parts = orders.flatMap((o) => o.supplierOrders.filter((s) => s.whatsappPhone === from).map((s) => ({ order: o, part: s })));
  if (parts.length === 0) return;

  const byQuote = message.quotedId ? parts.find((p) => p.part.messageIds.includes(message.quotedId!)) : undefined;
  const numbers = [...message.text.matchAll(/\d{4,6}/g)].map((m) => Number(m[0]));
  const open = parts.filter((p) => OPEN.includes(p.part.status as SupplierOrderStatus));
  const byNumber = open.find((p) => numbers.includes(p.order.number));
  const target = byQuote ?? byNumber ?? (open.length === 1 ? open[0] : undefined);
  const approval = isApprovalText(message.text);

  if (!target) {
    if (approval && open.length > 1) {
      await Outbox.create({
        kind: "reply",
        to: from,
        text: `תודה! יש כמה הזמנות פתוחות (${open.map((p) => `${p.order.number} – ${p.order.businessName}`).join(", ")}).\nלאישור, השיבו (Reply) על הודעת ההזמנה עצמה, או כתבו "מאושר" עם מספר ההזמנה.`,
      });
    }
    return;
  }

  const now = new Date();
  const note = message.text.slice(0, 500);
  if (approval && OPEN.includes(target.part.status as SupplierOrderStatus)) {
    await Order.updateOne(
      { _id: target.order._id, "supplierOrders.supplierId": target.part.supplierId },
      { $set: { "supplierOrders.$.status": "confirmed" }, $push: { "supplierOrders.$.statusHistory": { status: "confirmed", at: now, note: `הספק: ${note}` } } },
    );
    await Outbox.create({
      accountId: target.order.accountId,
      orderId: target.order._id,
      supplierId: target.part.supplierId,
      kind: "reply",
      to: from,
      text: `✅ תודה! הזמנה ${target.order.number} של ${target.order.businessName} סומנה כמאושרת.`,
    });
  } else {
    // Any other text: the owner sees it on the order page.
    await Order.updateOne(
      { _id: target.order._id, "supplierOrders.supplierId": target.part.supplierId },
      { $push: { "supplierOrders.$.statusHistory": { status: target.part.status, at: now, note: `הספק: ${note}` } } },
    );
  }
}
