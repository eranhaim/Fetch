import {
  buildOrderUpdateMessage,
  buildSupplierOrderMessage,
  CLOSED_STATUSES,
  computeTotals,
  lineTotal,
  nextDeliveryDate,
  roundQty,
  sumTotals,
  type MessageSender,
  type OrderCreateInput,
  type SupplierOrderStatus,
} from "@fetch/shared";
import { Types } from "mongoose";
import type { AuthContext } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { Account } from "../models/account.ts";
import { nextOrderNumber } from "../models/counter.ts";
import { Order } from "../models/order.ts";
import { Outbox } from "../models/outbox.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";
import { User } from "../models/user.ts";

type ParsedOrderInput = OrderCreateInput & { deliveryAddress: string };

async function senderFor(ctx: AuthContext, deliveryAddress?: string): Promise<MessageSender & { vatRate: number }> {
  const [account, user] = await Promise.all([
    Account.findById(ctx.accountId).lean(),
    User.findById(ctx.userId).select({ name: 1, phone: 1 }).lean(),
  ]);
  if (!account || !user) throw new HttpError(401, "נדרשת התחברות");
  return {
    businessName: account.businessName,
    ownerName: account.ownerName,
    contactName: user.name,
    contactPhone: user.phone || account.phone,
    deliveryAddress: deliveryAddress ?? account.deliveryAddress,
    vatRate: account.vatRate,
  };
}

/**
 * Creates an order and splits it by supplier (spec sections 9–10).
 * The server takes the prices from the catalog, never from the client, and sets the nearest delivery date.
 * Each supplier part goes to the outbox; the Fetch bot sends it. The same idempotency key never makes two orders.
 */
export async function createOrder(ctx: AuthContext, input: ParsedOrderInput, now: Date = new Date()) {
  const existing = await Order.findOne({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey }).lean();
  if (existing) return { order: existing, duplicate: true };

  const sender = await senderFor(ctx, input.deliveryAddress);

  const quantities = new Map<string, number>();
  for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);

  const productIds = [...quantities.keys()].map((id) => new Types.ObjectId(id));
  const products = await Product.find({ _id: { $in: productIds }, accountId: ctx.accountId }).lean();
  if (products.length !== productIds.length) throw new HttpError(409, "חלק מהמוצרים בסל כבר לא קיימים. נא לרענן את הסל.");

  const supplierIds = [...new Set(products.map((p) => p.supplierId.toString()))];
  const suppliers = await Supplier.find({ _id: { $in: supplierIds.map((id) => new Types.ObjectId(id)) }, accountId: ctx.accountId, archivedAt: null }).lean();
  if (suppliers.length !== supplierIds.length) throw new HttpError(409, "אחד הספקים בסל הוסר. נא לרענן את הסל.");

  const vatRate = sender.vatRate;
  const orderNumber = await nextOrderNumber(ctx.accountId.toString());
  const supplierOptions = new Map((input.suppliers ?? []).map((s) => [s.supplierId, s]));

  const supplierOrders = suppliers
    .map((supplier) => {
      const supplierId = supplier._id.toString();
      const options = supplierOptions.get(supplierId);
      const items = products
        .filter((p) => p.supplierId.toString() === supplierId)
        .sort((a, b) => a.category.localeCompare(b.category, "he") || a.name.localeCompare(b.name, "he"))
        .map((p) => {
          const line = { unitPrice: p.price, quantity: quantities.get(p._id.toString()) ?? 0, priceIncludesVat: p.priceIncludesVat };
          return { productId: p._id, name: p.name, unit: p.unit, packSize: p.packSize, sku: p.sku, category: p.category, imageUrl: p.imageUrl, emoji: p.emoji, ...line, lineTotal: lineTotal(line) };
        });
      const totals = computeTotals(items, vatRate, supplier.deliveryFee);
      // The nearest delivery day of the supplier (partners: no date choice).
      const requestedDeliveryDate = nextDeliveryDate(supplier.deliveryDays, supplier.orderCutoffTime, now) ?? "";
      const notes = options?.notes ?? "";
      const messageText = buildSupplierOrderMessage({
        ...sender,
        orderNumber,
        createdAt: now,
        requestedDeliveryDate,
        standingNotes: supplier.orderNotes,
        supplierNotes: notes,
        generalNotes: input.generalNotes,
        vatRate,
        items,
        totals,
      });
      return {
        supplierId: supplier._id,
        supplierName: supplier.name,
        supplierCategory: supplier.category,
        supplierLogoUrl: supplier.logoUrl,
        whatsappPhone: supplier.whatsappPhone,
        minOrder: supplier.minOrder,
        items,
        ...totals,
        requestedDeliveryDate,
        notes,
        status: "pending_send" as SupplierOrderStatus,
        statusHistory: [{ status: "pending_send", at: now, by: ctx.userId }],
        messageText,
      };
    })
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName, "he"));

  const totals = sumTotals(supplierOrders);
  try {
    const order = await Order.create({
      accountId: ctx.accountId,
      number: orderNumber,
      idempotencyKey: input.idempotencyKey,
      createdBy: ctx.userId,
      businessName: sender.businessName,
      deliveryAddress: sender.deliveryAddress,
      generalNotes: input.generalNotes ?? "",
      vatRate,
      supplierOrders,
      itemCount: quantities.size,
      net: totals.net,
      vat: totals.vat,
      total: totals.total,
      createdAt: now,
    });

    const outbox = supplierOrders
      .filter((so) => so.whatsappPhone)
      .map((so) => ({ accountId: ctx.accountId, orderId: order._id, supplierId: so.supplierId, kind: "order", poll: "approve", to: so.whatsappPhone, text: so.messageText }));
    if (outbox.length) await Outbox.insertMany(outbox);
    const noPhone = supplierOrders.filter((so) => !so.whatsappPhone);
    for (const so of noPhone) {
      await Order.updateOne(
        { _id: order._id, "supplierOrders.supplierId": so.supplierId },
        { $set: { "supplierOrders.$.status": "failed", "supplierOrders.$.lastError": "לספק אין מספר וואטסאפ" }, $push: { "supplierOrders.$.statusHistory": { status: "failed", at: now, note: "לספק אין מספר וואטסאפ" } } },
      );
    }

    await Product.bulkWrite(
      products.map((p) => ({ updateOne: { filter: { _id: p._id, accountId: ctx.accountId }, update: { $inc: { orderCount: 1 }, $set: { lastOrderedAt: now } } } })),
    );
    const saved = noPhone.length ? await Order.findById(order._id).lean() : order.toObject();
    return { order: saved ?? order.toObject(), duplicate: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const winner = await Order.findOne({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey }).lean();
      if (winner) return { order: winner, duplicate: true };
    }
    throw error;
  }
}

export async function updateSupplierOrderStatus(ctx: AuthContext, orderId: string, supplierId: string, status: SupplierOrderStatus, note = "") {
  const now = new Date();
  const set: Record<string, unknown> = { "supplierOrders.$.status": status };
  if (status === "sent") set["supplierOrders.$.sentAt"] = now;
  const order = await Order.findOneAndUpdate(
    { _id: new Types.ObjectId(orderId), accountId: ctx.accountId, "supplierOrders.supplierId": new Types.ObjectId(supplierId) },
    { $set: set, $push: { "supplierOrders.$.statusHistory": { status, at: now, by: ctx.userId, note } } },
    { returnDocument: "after" },
  ).lean();
  if (!order) throw notFound("ההזמנה");
  return order;
}

/**
 * Lowers quantities or removes lines of one supplier part (0 = remove). If no line is left, the part is cancelled.
 * The supplier gets a short update message from the bot.
 */
export async function changeSupplierOrderItems(ctx: AuthContext, orderId: string, supplierId: string, changes: { productId: string; quantity: number }[]) {
  const order = await Order.findOne({ _id: orderId, accountId: ctx.accountId }).lean();
  if (!order) throw notFound("ההזמנה");
  const index = order.supplierOrders.findIndex((s) => s.supplierId.toString() === supplierId);
  const part = order.supplierOrders[index];
  if (!part) throw notFound("הספק בהזמנה");
  if (CLOSED_STATUSES.includes(part.status as SupplierOrderStatus)) throw new HttpError(409, "ההזמנה כבר סופקה או בוטלה");

  const wanted = new Map(changes.map((c) => [c.productId, roundQty(c.quantity)]));
  const changed: { name: string; unit: string; oldQuantity: number; newQuantity: number }[] = [];
  const items = (part.items as OrderItem[])
    .map((item): OrderItem => {
      const next = wanted.get(item.productId.toString());
      if (next === undefined || next === item.quantity) return item;
      if (next > item.quantity) throw new HttpError(400, "אפשר רק להפחית כמויות. להוספה, בצעו הזמנה חדשה.");
      changed.push({ name: item.name, unit: item.unit, oldQuantity: item.quantity, newQuantity: next });
      const line = { unitPrice: item.unitPrice, quantity: next, priceIncludesVat: item.priceIncludesVat };
      return { ...item, quantity: next, lineTotal: lineTotal(line) };
    })
    .filter((item) => item.quantity > 0);
  if (changed.length === 0) return order;

  const cancelled = items.length === 0;
  return applyPartChange(ctx, order, index, items, cancelled, changed);
}

/** Cancels one supplier part, or the whole order when supplierId is omitted. */
export async function cancelOrder(ctx: AuthContext, orderId: string, supplierId?: string) {
  const order = await Order.findOne({ _id: orderId, accountId: ctx.accountId }).lean();
  if (!order) throw notFound("ההזמנה");
  let result = order;
  for (const [index, part] of order.supplierOrders.entries()) {
    if (supplierId && part.supplierId.toString() !== supplierId) continue;
    if (CLOSED_STATUSES.includes(part.status as SupplierOrderStatus)) continue;
    result = await applyPartChange(ctx, result, index, part.items as OrderItem[], true, []);
  }
  return result;
}

/** A plain order line (lean). */
type OrderItem = { productId: Types.ObjectId; name: string; unit: string; packSize: number; sku: string; category: string; imageUrl: string; emoji: string; unitPrice: number; priceIncludesVat: boolean; quantity: number; lineTotal: number };

type OrderDoc = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;
const loadOrder = (id: Types.ObjectId) => Order.findById(id).lean();

async function applyPartChange(
  ctx: AuthContext,
  order: OrderDoc,
  index: number,
  items: OrderItem[],
  cancelled: boolean,
  changed: { name: string; unit: string; oldQuantity: number; newQuantity: number }[],
): Promise<OrderDoc> {
  const part = order.supplierOrders[index]!;
  const now = new Date();
  const totals = cancelled
    ? { itemsNet: part.itemsNet, deliveryFee: part.deliveryFee, net: part.net, vat: part.vat, total: part.total }
    : computeTotals(items, order.vatRate, part.deliveryFee);
  const wasSent = part.status !== "pending_send" && part.status !== "failed";
  const parts = order.supplierOrders.map((s, i) => (i === index ? { ...s, ...totals } : s));
  const live = parts.filter((s, i) => (i === index ? !cancelled : s.status !== "cancelled" && s.status !== "cancel_pending"));
  // A part the supplier already got waits for his "קיבלתי"; one he never got is cancelled at once.
  const cancelStatus = wasSent ? "cancel_pending" : "cancelled";
  const orderTotals = sumTotals(live);
  
  await Order.updateOne(
    { _id: order._id, accountId: ctx.accountId },
    {
      $set: {
        [`supplierOrders.${index}.items`]: cancelled ? part.items : items,
        [`supplierOrders.${index}.itemsNet`]: totals.itemsNet,
        [`supplierOrders.${index}.net`]: totals.net,
        [`supplierOrders.${index}.vat`]: totals.vat,
        [`supplierOrders.${index}.total`]: totals.total,
        ...(cancelled ? { [`supplierOrders.${index}.status`]: cancelStatus } : wasSent ? { [`supplierOrders.${index}.status`]: "awaiting_confirmation" } : {}),
        net: orderTotals.net,
        vat: orderTotals.vat,
        total: orderTotals.total,
      },
      $push: {
        [`supplierOrders.${index}.statusHistory`]: {
          status: cancelled ? cancelStatus : wasSent ? "awaiting_confirmation" : part.status,
          at: now,
          by: ctx.userId,
          note: cancelled ? (wasSent ? "נשלחה לספק הודעת ביטול" : "ההזמנה בוטלה") : `עודכן: ${changed.map((c) => (c.newQuantity === 0 ? `${c.name} הוסר` : `${c.name} ${c.oldQuantity}→${c.newQuantity}`)).join(", ")}`,
        },
      },
    },
  );

  if (part.whatsappPhone) {
    if (!wasSent) {
      // Not sent yet: replace the waiting order message instead of sending an update.
      await Outbox.deleteMany({ orderId: order._id, supplierId: part.supplierId, kind: "order", status: { $in: ["pending", "failed"] } });
      if (!cancelled) {
        const sender = await senderFor(ctx, order.deliveryAddress);
        const text = buildSupplierOrderMessage({ ...sender, orderNumber: order.number, createdAt: order.createdAt, requestedDeliveryDate: part.requestedDeliveryDate, supplierNotes: part.notes, generalNotes: order.generalNotes, vatRate: order.vatRate, items, totals });
        await Order.updateOne({ _id: order._id }, { $set: { [`supplierOrders.${index}.messageText`]: text, [`supplierOrders.${index}.status`]: "pending_send" } });
        await Outbox.create({ accountId: ctx.accountId, orderId: order._id, supplierId: part.supplierId, kind: "order", poll: "approve", to: part.whatsappPhone, text });
      }
    } else {
      const sender = await senderFor(ctx, order.deliveryAddress);
      const text = buildOrderUpdateMessage({ ...sender, orderNumber: order.number, changes: changed, cancelled, totals: cancelled ? undefined : totals });
      await Outbox.create({ accountId: ctx.accountId, orderId: order._id, supplierId: part.supplierId, kind: cancelled ? "cancel" : "update", poll: cancelled ? "ack" : "approve", to: part.whatsappPhone, text });
    }
  }
  const updated = await loadOrder(order._id);
  if (!updated) throw notFound("ההזמנה");
  return updated;
}
