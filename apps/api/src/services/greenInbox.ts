import { israelNow, type SupplierOrderStatus } from "@fetch/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Types } from "mongoose";
import { greenEnabled, startGreenReceiver, type GreenEvent } from "../lib/greenapi.ts";
import { handleIncoming, notifyOwner } from "../lib/whatsapp.ts";
import { Invoice } from "../models/invoice.ts";
import { Order } from "../models/order.ts";
import { Outbox } from "../models/outbox.ts";
import { checkInvoice, saveInvoiceFile } from "../routes/invoices.ts";

/**
 * What arrives at the Fetch bot through Green API:
 * texts and poll taps (the normal supplier flow), files (invoices go to the business), and failed sends.
 */

const MAX_FILE_BYTES = 15 * 1024 * 1024;
/** Parts that can have an invoice: the order reached the supplier and was not cancelled. */
const NOT_INVOICEABLE: SupplierOrderStatus[] = ["awaiting_owner", "pending_send", "failed", "cancel_pending", "cancelled"];

async function supplierParts(from: string) {
  const since = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
  const orders = await Order.find({ createdAt: { $gte: since }, supplierOrders: { $elemMatch: { whatsappPhone: from } } })
    .select({ number: 1, businessName: 1, accountId: 1, supplierOrders: 1 })
    .sort({ createdAt: -1 })
    .lean();
  return orders.flatMap((o) => o.supplierOrders.filter((s) => s.whatsappPhone === from).map((part) => ({ order: o, part })));
}

const reply = (to: string, text: string, accountId: Types.ObjectId | null = null) => Outbox.create({ accountId, kind: "reply", to, text });

/** A supplier sent a photo or PDF: it is filed as an invoice of the business, then checked against the order. */
async function handleFile(event: Extract<GreenEvent, { type: "file" }>, log: FastifyBaseLogger): Promise<void> {
  const parts = await supplierParts(event.from);
  if (parts.length === 0) return;
  if (event.kind === "audio") return void (await reply(event.from, "🙏 תודה! הבוט לא שומע הודעות קוליות. אפשר לכתוב את זה בהודעה?"));
  if (event.kind === "video") return;
  const mime = event.mime || (event.kind === "image" ? "image/jpeg" : "");
  if (mime !== "application/pdf" && !mime.startsWith("image/")) return void (await reply(event.from, "📄 אפשר לשלוח חשבונית כתמונה או כקובץ PDF. תודה!"));

  // Which order: the order number in the caption or file name; else the latest one, if all are of one business.
  const live = parts.filter((p) => !NOT_INVOICEABLE.includes(p.part.status as SupplierOrderStatus));
  if (live.length === 0) return;
  const numbers = [...`${event.caption} ${event.fileName}`.matchAll(/\d{4,6}/g)].map((m) => Number(m[0]));
  const byNumber = live.find((p) => numbers.includes(p.order.number));
  const businesses = new Set(live.map((p) => p.order.accountId.toString()));
  const target = byNumber ?? (businesses.size === 1 ? live[0] : undefined);
  if (!target) {
    return void (await reply(event.from, `📄 קיבלנו את הקובץ, תודה! לאיזו הזמנה הוא שייך?
שלחו אותו שוב עם מספר ההזמנה בכיתוב (${live.slice(0, 4).map((p) => `${p.order.number} – ${p.order.businessName}`).join(", ")}).`));
  }

  const response = await fetch(event.url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`file download ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_FILE_BYTES) return void (await reply(event.from, "📄 הקובץ גדול מדי (עד 15MB). אפשר לשלוח תמונה?"));

  const { order, part } = target;
  const saved = await saveInvoiceFile(order.accountId, buffer, mime);
  const invoice = await Invoice.create({
    accountId: order.accountId,
    supplierId: part.supplierId,
    month: israelNow().iso.slice(0, 7),
    note: `התקבלה מ${part.supplierName} בוואטסאפ`,
    fileKey: saved.key,
    mime: saved.mime,
  });
  const now = new Date();
  await Order.updateOne(
    { _id: order._id, "supplierOrders.supplierId": part.supplierId },
    { $push: { "supplierOrders.$.conversation": { from: "supplier", text: "📄 שלח חשבונית (קובץ)", at: now } } },
  );
  await reply(event.from, `📄 תודה! החשבונית נשמרה אצל ${order.businessName} (הזמנה ${order.number}).`, order.accountId);
  void checkInvoice(invoice._id.toString(), log);
}

/** WhatsApp could not deliver a message (for example the number has no WhatsApp). */
async function handleStatus(event: Extract<GreenEvent, { type: "status" }>): Promise<void> {
  const errors: Record<string, string> = {
    noAccount: "למספר הזה אין וואטסאפ",
    failed: "וואטסאפ לא הצליח למסור את ההודעה",
  };
  const error = errors[event.status];
  if (!error) return;
  const job = await Outbox.findOneAndUpdate({ messageId: event.messageId }, { $set: { status: "failed", lastError: error } }).lean();
  if (!job || job.kind !== "order" || !job.orderId || !job.supplierId) return;
  const order = await Order.findOneAndUpdate(
    { _id: job.orderId, "supplierOrders.supplierId": job.supplierId },
    {
      $set: { "supplierOrders.$.status": "failed", "supplierOrders.$.lastError": error, "supplierOrders.$.waitingSince": null },
      $push: { "supplierOrders.$.statusHistory": { status: "failed", at: new Date(), note: error } },
    },
    { returnDocument: "after" },
  )
    .select({ number: 1, accountId: 1, supplierOrders: 1 })
    .lean();
  const part = order?.supplierOrders.find((s) => s.supplierId.equals(job.supplierId!));
  if (order && part) {
    await notifyOwner(order.accountId, `⚠️ הזמנה ${order.number} לא הגיעה ל*${part.supplierName}*: ${error}.
בדקו את מספר הוואטסאפ של הספק ושלחו שוב מהאפליקציה.`);
  }
}

export function startGreenInbox(log: FastifyBaseLogger): () => void {
  if (!greenEnabled()) return () => undefined;
  log.info("WhatsApp bot: Green API");
  return startGreenReceiver(log, async (event) => {
    if (event.type === "text") await handleIncoming({ from: event.from, text: event.text.slice(0, 4000), quotedId: event.quotedId });
    else if (event.type === "file") await handleFile(event, log);
    else await handleStatus(event);
  });
}
