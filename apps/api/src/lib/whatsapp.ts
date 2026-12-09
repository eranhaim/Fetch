import { buildReminderMessage, isApprovalText, israelNow, normalizePhone, weekdayOf, type SupplierOrderStatus } from "@fetch/shared";
import { Account } from "../models/account.ts";
import { isAiEnabled, supplierTurn, type SupplierTurn } from "./ai.ts";
import type { FastifyBaseLogger } from "fastify";
import { Types } from "mongoose";
import { config } from "../config.ts";
import { Order } from "../models/order.ts";
import { Outbox } from "../models/outbox.ts";
import { Supplier } from "../models/supplier.ts";
import { markDeliveredParts } from "../services/delivery.ts";
import { HttpError } from "./errors.ts";
import { greenEnabled, greenLogout, greenSend, greenStatus } from "./greenapi.ts";

/**
 * The Fetch WhatsApp bot: one number, linked by QR code. Two providers:
 * Green API (when GREEN_API_* is set), or the Python service in apps/whatsapp.
 * The API never waits for WhatsApp: messages go to the outbox, and this worker sends them.
 */

export type BotState = "connected" | "disconnected" | "qr" | "unavailable";
export interface BotStatus {
  state: BotState;
  qr?: string;
  phone?: string;
  /** Why the bot is not connected, in Hebrew (Green API only). */
  detail?: string;
}

export const botProvider = (): "green" | "python" | "none" =>
  greenEnabled() ? "green" : config.WHATSAPP_SERVICE_URL && config.WHATSAPP_SECRET ? "python" : "none";
const enabled = () => botProvider() !== "none";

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
  // Green API allows one state request per second: even a "fresh" status may be 1.5 seconds old.
  if (cachedStatus && Date.now() - cachedStatus.at < (fresh ? 1_500 : 5_000)) return cachedStatus.value;
  try {
    // watch=1: the admin page is open, so the Python service starts a new pairing when the QR code expired.
    const value = botProvider() === "green" ? await greenStatus() : await call<BotStatus>(fresh ? "/status?watch=1" : "/status");
    cachedStatus = { at: Date.now(), value };
    return value;
  } catch {
    const value: BotStatus = { state: "unavailable" };
    cachedStatus = { at: Date.now(), value };
    return value;
  }
}

/** A new QR code now (admin button). Green API gives a new code on every request; the Python service restarts. */
export async function botNewQr(): Promise<void> {
  cachedStatus = null;
  if (botProvider() === "python") await call("/restart", { method: "POST" });
}

export async function botLogout(): Promise<void> {
  if (botProvider() === "green") await greenLogout();
  else await call("/logout", { method: "POST" });
  cachedStatus = null;
}

const POLLS = {
  approve: { name: "אישור ההזמנה", options: ["✅ מאשר", "⚠️ יש בעיה"] },
  ack: { name: "אישור קבלת הביטול", options: ["✅ קיבלתי", "⚠️ יש בעיה"] },
} as const;

/** Sends a text, and a poll under it when asked (the "button" of a regular WhatsApp number). Returns all message ids. */
async function sendText(to: string, text: string, poll: "" | "approve" | "ack" = ""): Promise<string[]> {
  if (botProvider() === "green") return greenSend(to, text, poll ? POLLS[poll] : undefined);
  const body = { to, text, ...(poll ? { poll: POLLS[poll] } : {}) };
  const result = await call<{ id: string; pollId?: string }>("/send", { method: "POST", body: JSON.stringify(body) });
  return [result.id, ...(result.pollId ? [result.pollId] : [])];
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
        const ids = await sendText(job.to, job.text, (job.poll ?? "") as "" | "approve" | "ack");
        await Outbox.updateOne({ _id: job._id }, { $set: { status: "sent", messageId: ids[0] }, $inc: { attempts: 1 } });
        if (job.orderId && job.supplierId) {
          const now = new Date();
          // A new question to the supplier: the wait (reminder, then owner alert) starts again.
          const waiting = { "supplierOrders.$.waitingSince": now, "supplierOrders.$.reminderSentAt": null, "supplierOrders.$.alertAt": null };
          const pushIds = { "supplierOrders.$.messageIds": { $each: ids } };
          if (job.kind === "order") {
            await setSupplierStatus(job.orderId, job.supplierId, "awaiting_confirmation", { "supplierOrders.$.sentAt": now, "supplierOrders.$.lastError": "", ...waiting }, pushIds);
          } else if (job.kind === "update" || job.kind === "cancel") {
            await Order.updateOne({ _id: job.orderId, "supplierOrders.supplierId": job.supplierId }, { $set: waiting, $push: pushIds });
          } else if (job.kind === "reminder" || job.kind === "discrepancy" || job.kind === "reply") {
            await Order.updateOne({ _id: job.orderId, "supplierOrders.supplierId": job.supplierId }, { $push: pushIds });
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

// ── No answer: one reminder, then an alert for the owner ──────────────

const REMINDER_AFTER_MS = 60 * 60 * 1000;
const ALERT_AFTER_MS = 60 * 60 * 1000;
const WAITING: SupplierOrderStatus[] = ["awaiting_confirmation", "cancel_pending"];

async function remindAndAlert(): Promise<void> {
  if (isQuietTime()) return;
  const now = Date.now();
  const orders = await Order.find({
    supplierOrders: { $elemMatch: { status: { $in: WAITING }, waitingSince: { $ne: null, $lte: new Date(now - REMINDER_AFTER_MS) }, alertAt: null } },
  })
    .select({ accountId: 1, number: 1, businessName: 1, supplierOrders: 1 })
    .limit(50)
    .lean();
  for (const order of orders) {
    for (const part of order.supplierOrders) {
      if (!WAITING.includes(part.status as SupplierOrderStatus) || !part.waitingSince || part.alertAt) continue;
      const filter = { _id: order._id, "supplierOrders.supplierId": part.supplierId };
      if (!part.reminderSentAt) {
        if (now - part.waitingSince.getTime() < REMINDER_AFTER_MS) continue;
        const cancelling = part.status === "cancel_pending";
        await Outbox.create({
          accountId: order.accountId,
          orderId: order._id,
          supplierId: part.supplierId,
          kind: "reminder",
          poll: cancelling ? "ack" : "approve",
          to: part.whatsappPhone,
          text: buildReminderMessage({ businessName: order.businessName, orderNumber: order.number, cancelling }),
        });
        await Order.updateOne(filter, { $set: { "supplierOrders.$.reminderSentAt": new Date() } });
      } else if (now - part.reminderSentAt.getTime() >= ALERT_AFTER_MS) {
        await Order.updateOne(filter, {
          $set: { "supplierOrders.$.alertAt": new Date() },
          $push: { "supplierOrders.$.statusHistory": { status: part.status, at: new Date(), note: "הספק לא ענה גם אחרי תזכורת" } },
        });
      }
    }
  }
}

export function startOutboxWorker(logger: FastifyBaseLogger): () => void {
  log = logger;
  const reminders = setInterval(() => void remindAndAlert().catch((e) => log?.error(e)), 60_000);
  // Confirmed orders whose delivery day has passed become "סופקה".
  const delivered = () => void markDeliveredParts().catch((e) => log?.error(e));
  const deliveries = setInterval(delivered, 10 * 60_000);
  setTimeout(delivered, 30_000);
  // A job that was "sending" when the server stopped goes back to the queue.
  void Outbox.updateMany({ status: "sending" }, { $set: { status: "pending" } }).catch(() => undefined);
  const timer = setInterval(() => void tick().catch((e) => log?.error(e)), 4_000);
  return () => {
    clearInterval(timer);
    clearInterval(reminders);
    clearInterval(deliveries);
  };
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

const OPEN: SupplierOrderStatus[] = ["sent", "received", "awaiting_confirmation", "cancel_pending"];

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
  // Open = waiting for an answer, or a chat with the bot in the last 48 hours (for example about an invoice).
  const recentChat = (p: (typeof parts)[number]) => {
    const last = p.part.conversation?.at(-1);
    return Boolean(last?.at && Date.now() - new Date(last.at).getTime() < 48 * 60 * 60 * 1000);
  };
  const open = parts.filter((p) => OPEN.includes(p.part.status as SupplierOrderStatus) || recentChat(p));
  const byNumber = open.find((p) => numbers.includes(p.order.number));
  const target = byQuote ?? byNumber ?? (open.length === 1 ? open[0] : undefined);
  const approval = isApprovalText(message.text);

  if (!target) {
    if (open.length > 1) {
      await Outbox.create({
        kind: "reply",
        to: from,
        text: `תודה! יש כמה הזמנות פתוחות (${open.map((p) => `${p.order.number} – ${p.order.businessName}`).join(", ")}).
השיבו (Reply) על ההודעה של ההזמנה הנכונה, או כתבו את מספר ההזמנה.`,
      });
    }
    return;
  }

  const now = new Date();
  const note = message.text.slice(0, 500);
  const filter = { _id: target.order._id, "supplierOrders.supplierId": target.part.supplierId };
  const cancelling = target.part.status === "cancel_pending";
  const waitingForAnswer = OPEN.includes(target.part.status as SupplierOrderStatus);

  const close = async (status: SupplierOrderStatus) => {
    await Order.updateOne(filter, {
      $set: { "supplierOrders.$.status": status, "supplierOrders.$.waitingSince": null, "supplierOrders.$.alertAt": null },
      $push: { "supplierOrders.$.statusHistory": { status, at: now, note: `הספק: ${note}` }, "supplierOrders.$.conversation": { from: "supplier", text: note, at: now } },
    });
    await Outbox.create({
      accountId: target.order.accountId,
      orderId: target.order._id,
      supplierId: target.part.supplierId,
      kind: "reply",
      to: from,
      text: status === "cancelled"
        ? `👍 תודה! הביטול של הזמנה ${target.order.number} (${target.order.businessName}) נרשם.`
        : `✅ תודה! הזמנה ${target.order.number} של ${target.order.businessName} סומנה כמאושרת.`,
    });
  };

  if (approval && waitingForAnswer) return close(cancelling ? "cancelled" : "confirmed");

  // Any other text: Claude understands the supplier, asks follow-up questions, and summarises for the owner.
  await Order.updateOne(filter, { $push: { "supplierOrders.$.conversation": { from: "supplier", text: note, at: now } } });
  const conversation = [...(target.part.conversation ?? []), { from: "supplier", text: note, at: now }];
  const botTurns = conversation.filter((m) => m.from === "bot").length;
  let turn: SupplierTurn | null = null;
  if (isAiEnabled() && botTurns < 8) {
    try {
      turn = await supplierTurn({
        businessName: target.order.businessName,
        orderNumber: target.order.number,
        status: target.part.status,
        items: target.part.items.map((i) => ({ name: i.name, quantity: i.quantity })),
        conversation: conversation.slice(-12).map((m) => ({ from: m.from ?? "supplier", text: m.text ?? "" })),
      });
    } catch (error) {
      log?.warn({ err: error }, "supplier turn failed");
    }
  }
  if (turn && waitingForAnswer && (turn.intent === "approve" || (cancelling && turn.intent === "cancel_ack"))) {
    return close(cancelling ? "cancelled" : "confirmed");
  }
  const summary = turn?.owner_summary?.trim() || (turn ? "" : `הספק כתב: ${note}`);
  await Order.updateOne(filter, {
    ...(summary ? { $set: { "supplierOrders.$.issueSummary": summary } } : {}),
    $push: { "supplierOrders.$.statusHistory": { status: target.part.status, at: now, note: `הספק: ${note}` } },
  });
  if (turn?.reply.trim()) {
    await Outbox.create({ accountId: target.order.accountId, orderId: target.order._id, supplierId: target.part.supplierId, kind: "reply", to: from, text: turn.reply.trim() });
    await Order.updateOne(filter, { $push: { "supplierOrders.$.conversation": { from: "bot", text: turn.reply.trim(), at: new Date() } } });
  }
  if (summary) {
    await notifyOwner(target.order.accountId, `📣 *${target.part.supplierName}* – הזמנה ${target.order.number}
${summary}

${config.APP_URL}/orders/${target.order._id}`);
  }
}

/** A WhatsApp message from the bot to the business owner (the account phone). */
export async function notifyOwner(accountId: Types.ObjectId, text: string): Promise<void> {
  const account = await Account.findById(accountId).select({ phone: 1 }).lean();
  if (!account?.phone) return;
  await Outbox.create({ accountId, kind: "reply", to: account.phone, text });
}

// ── Quiet hours: no reminders at night and on Shabbat (partners' request) ──

export function isQuietTime(date = new Date()): boolean {
  const { iso, minutes } = israelNow(date);
  const day = weekdayOf(iso);
  if (minutes < 7 * 60 || minutes >= 22 * 60) return true;
  if (day === 5 && minutes >= 15 * 60) return true;
  if (day === 6 && minutes < 20 * 60) return true;
  return false;
}
