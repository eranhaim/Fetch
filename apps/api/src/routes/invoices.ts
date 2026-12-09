import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildDiscrepancyMessage, invoiceUpdateSchema, israelNow, monthKey, objectId } from "@fetch/shared";
import type { FastifyBaseLogger } from "fastify";
import { checkInvoiceAgainstOrders, isAiEnabled } from "../lib/ai.ts";
import { Order } from "../models/order.ts";
import { Outbox } from "../models/outbox.ts";
import { notifyOwner } from "../lib/whatsapp.ts";
import { markPartSupplied } from "../services/delivery.ts";
import type { Types } from "mongoose";
import type { FastifyInstance } from "fastify";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { z } from "zod";
import { config } from "../config.ts";
import { auth } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Account } from "../models/account.ts";
import { Invoice } from "../models/invoice.ts";
import { Supplier } from "../models/supplier.ts";

/** Private folder: invoices are never served from /uploads; only through the routes below. */
const privateDir = () => path.join(config.uploadDir, "..", "private");
const filePath = (key: string) => path.join(privateDir(), key);

const params = z.object({ id: objectId });

/**
 * Compares an invoice with the supplier's recent orders (partners' request).
 * On a mismatch: the owner sees it on the invoice, and the supplier gets a WhatsApp message.
 */
export async function checkInvoice(invoiceId: string, log?: FastifyBaseLogger): Promise<void> {
  const invoice = await Invoice.findById(invoiceId).lean();
  if (!invoice) return;
  const setCheck = (check: Record<string, unknown>) => Invoice.updateOne({ _id: invoice._id }, { $set: { check: { ...check, checkedAt: new Date() } } });
  if (!invoice.supplierId || !isAiEnabled()) return void (await setCheck({ status: "skipped", summary: invoice.supplierId ? "" : "בחרו ספק כדי לבדוק מול ההזמנה" }));
  try {
    const since = new Date(invoice.createdAt.getTime() - 30 * 24 * 60 * 60 * 1000);
    const orders = await Order.find({ accountId: invoice.accountId, createdAt: { $gte: since }, "supplierOrders.supplierId": invoice.supplierId })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();
    const candidates = orders
      .map((o) => ({ order: o, part: o.supplierOrders.find((s) => s.supplierId.equals(invoice.supplierId!) && s.status !== "cancelled" && s.status !== "cancel_pending") }))
      .filter((c): c is { order: (typeof orders)[number]; part: NonNullable<typeof c.part> } => Boolean(c.part));
    if (candidates.length === 0) return void (await setCheck({ status: "no_order", summary: "לא נמצאה הזמנה מהספק הזה בחודש האחרון" }));
    const bytes = await readFile(filePath(invoice.fileKey));
    const result = await checkInvoiceAgainstOrders(
      { data: bytes.toString("base64"), mime: invoice.mime },
      candidates.map((c) => ({
        orderNumber: c.order.number,
        date: c.order.createdAt.toISOString().slice(0, 10),
        items: c.part.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: i.unitPrice / 100, priceIncludesVat: i.priceIncludesVat })),
      })),
    );
    const match = candidates.find((c) => c.order.number === result.order_number);
    if (!match) return void (await setCheck({ status: "no_order", summary: result.summary }));
    const mismatch = !result.matches && result.discrepancies.length > 0;
    await setCheck({ status: mismatch ? "mismatch" : "ok", orderId: match.order._id, orderNumber: match.order.number, summary: result.summary, discrepancies: result.discrepancies });
    // The invoice comes with the goods: the order part is "supplied".
    await markPartSupplied(match.order._id, invoice.supplierId, "סופקה (התקבלה חשבונית)");
    if (mismatch) {
      const lines = result.discrepancies.map((d) => `${d.product}: ${d.issue}`);
      // Partners: tell both sides, and keep talking with the supplier (his replies go to the bot chat).
      await notifyOwner(invoice.accountId, `⚠️ *פער בחשבונית של ${match.part.supplierName}* – הזמנה ${match.order.number}
${lines.map((l) => `• ${l}`).join("\n")}

הבוט פנה לספק ויעדכן אותך.`);
      if (match.part.whatsappPhone) {
        const text = buildDiscrepancyMessage({ businessName: match.order.businessName, orderNumber: match.order.number, lines });
        await Outbox.create({ accountId: invoice.accountId, orderId: match.order._id, supplierId: invoice.supplierId, kind: "discrepancy", to: match.part.whatsappPhone, text });
        await Order.updateOne(
          { _id: match.order._id, "supplierOrders.supplierId": invoice.supplierId },
          { $push: { "supplierOrders.$.conversation": { from: "bot", text, at: new Date() } }, $set: { "supplierOrders.$.issueSummary": result.summary } },
        );
      }
    }
  } catch (error) {
    log?.warn({ err: error, invoiceId }, "invoice check failed");
    await setCheck({ status: "failed", summary: "הבדיקה נכשלה. נסו שוב." });
  }
}

/** Stores an invoice photo (as a readable JPEG, up to 2400 px) or PDF in the private folder. */
export async function saveInvoiceFile(accountId: Types.ObjectId, buffer: Buffer, mimeType: string): Promise<{ key: string; mime: string }> {
  let mime = mimeType;
  let output: Buffer;
  let ext: string;
  if (mime === "application/pdf") {
    output = buffer;
    ext = "pdf";
  } else if (mime.startsWith("image/")) {
    try {
      output = await sharp(buffer, { limitInputPixels: 80_000_000 }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    } catch {
      throw new HttpError(400, "הקובץ אינו תמונה תקינה");
    }
    mime = "image/jpeg";
    ext = "jpg";
  } else {
    throw new HttpError(400, "ניתן להעלות תמונה או PDF");
  }
  const key = `${accountId.toString()}/${randomUUID()}.${ext}`;
  await mkdir(path.dirname(filePath(key)), { recursive: true });
  await writeFile(filePath(key), output);
  return { key, mime };
}

/** "החשבוניות שלי": photos of supplier invoices, filed by month and supplier, exported as one PDF. */
export async function invoiceRoutes(app: FastifyInstance) {
  app.get("/api/invoices", async (request) => {
    const { month } = z.object({ month: monthKey.optional() }).parse(request.query);
    const filter: Record<string, unknown> = { accountId: auth(request).accountId };
    if (month) filter.month = month;
    const invoices = await Invoice.find(filter).sort({ createdAt: -1 }).limit(500).select({ fileKey: 0 }).lean();
    return { invoices: toClient(invoices) };
  });

  app.post("/api/invoices", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { accountId } = auth(request);
    const file = await request.file({ limits: { fileSize: 15 * 1024 * 1024 } });
    if (!file) throw new HttpError(400, "לא נבחר קובץ");
    const field = (name: string) => {
      const f = file.fields[name];
      return f && !Array.isArray(f) && "value" in f ? String(f.value ?? "") : "";
    };
    const supplierId = field("supplierId");
    const month = monthKey.safeParse(field("month")).success ? field("month") : israelNow().iso.slice(0, 7);
    if (supplierId && !(await Supplier.exists({ _id: supplierId, accountId }))) throw notFound("הספק");

    const { key, mime } = await saveInvoiceFile(accountId, await file.toBuffer(), file.mimetype);
    const invoice = await Invoice.create({ accountId, supplierId: supplierId || null, month, note: field("note").slice(0, 300), fileKey: key, mime });
    void checkInvoice(invoice._id.toString(), request.log);
    const { fileKey: _omit, ...rest } = invoice.toObject();
    return reply.status(201).send({ invoice: toClient(rest) });
  });

  app.get("/api/invoices/:id/file", async (request, reply) => {
    const { id } = params.parse(request.params);
    const invoice = await Invoice.findOne({ _id: id, accountId: auth(request).accountId }).lean();
    if (!invoice) throw notFound("החשבונית");
    reply.header("cache-control", "private, max-age=3600").type(invoice.mime);
    return reply.send(createReadStream(filePath(invoice.fileKey)));
  });

  app.patch("/api/invoices/:id", async (request) => {
    const { accountId } = auth(request);
    const { id } = params.parse(request.params);
    const input = invoiceUpdateSchema.parse(request.body);
    if (input.supplierId && !(await Supplier.exists({ _id: input.supplierId, accountId }))) throw notFound("הספק");
    const set: Record<string, unknown> = { ...input };
    if (input.supplierId === "") set.supplierId = null;
    const invoice = await Invoice.findOneAndUpdate({ _id: id, accountId }, { $set: set }, { returnDocument: "after" }).select({ fileKey: 0 }).lean();
    if (!invoice) throw notFound("החשבונית");
    return { invoice: toClient(invoice) };
  });

  /** Check again (for example after choosing the supplier). */
  app.post("/api/invoices/:id/check", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
    const { id } = params.parse(request.params);
    const updated = await Invoice.findOneAndUpdate({ _id: id, accountId: auth(request).accountId }, { $set: { "check.status": "pending" } }, { returnDocument: "after" }).select({ fileKey: 0 }).lean();
    if (!updated) throw notFound("החשבונית");
    void checkInvoice(id, request.log);
    return { invoice: toClient(updated) };
  });

  app.delete("/api/invoices/:id", async (request, reply) => {
    const { id } = params.parse(request.params);
    const invoice = await Invoice.findOneAndDelete({ _id: id, accountId: auth(request).accountId }).lean();
    if (!invoice) throw notFound("החשבונית");
    await unlink(filePath(invoice.fileKey)).catch(() => undefined);
    return reply.status(204).send();
  });

  /** One PDF with all invoices of a month (optionally one supplier), for the accountant. */
  app.get("/api/invoices/export", async (request, reply) => {
    const { accountId } = auth(request);
    const query = z.object({ month: monthKey, supplierId: objectId.optional() }).parse(request.query);
    const filter: Record<string, unknown> = { accountId, month: query.month };
    if (query.supplierId) filter.supplierId = query.supplierId;
    const invoices = await Invoice.find(filter).sort({ createdAt: 1 }).lean();
    if (invoices.length === 0) throw new HttpError(404, "אין חשבוניות בחודש הזה");

    const pdf = await PDFDocument.create();
    for (const invoice of invoices) {
      const bytes = await readFile(filePath(invoice.fileKey)).catch(() => null);
      if (!bytes) continue;
      if (invoice.mime === "application/pdf") {
        const source = await PDFDocument.load(bytes, { ignoreEncryption: true }).catch(() => null);
        if (!source) continue;
        const pages = await pdf.copyPages(source, source.getPageIndices());
        pages.forEach((p) => pdf.addPage(p));
      } else {
        const image = await pdf.embedJpg(bytes);
        // A4 page, the image fitted with margins.
        const page = pdf.addPage([595, 842]);
        const scale = Math.min(555 / image.width, 802 / image.height, 1);
        const w = image.width * scale;
        const h = image.height * scale;
        page.drawImage(image, { x: (595 - w) / 2, y: (842 - h) / 2, width: w, height: h });
      }
    }
    const account = await Account.findById(accountId).select({ businessName: 1 }).lean();
    pdf.setTitle(`חשבוניות ${query.month} – ${account?.businessName ?? ""}`);
    const output = await pdf.save();
    const name = `invoices-${query.month}.pdf`;
    reply.header("content-disposition", `attachment; filename="${name}"`).type("application/pdf");
    return reply.send(Buffer.from(output));
  });
}
