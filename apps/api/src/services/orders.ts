import {
  buildSupplierOrderMessage,
  computeTotals,
  lineTotal,
  sumTotals,
  type OrderCreateInput,
  type SupplierOrderStatus,
} from "@fetch/shared";
import { Types } from "mongoose";
import type { AuthContext } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { Account } from "../models/account.ts";
import { nextOrderNumber } from "../models/counter.ts";
import { Order } from "../models/order.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";
import { User } from "../models/user.ts";

type ParsedOrderInput = OrderCreateInput & { deliveryAddress: string };

/**
 * Creates an order and splits it by supplier (spec sections 9–10).
 * The server takes the prices from the catalog, never from the client.
 * The same idempotency key always returns the same order (no double orders).
 */
export async function createOrder(ctx: AuthContext, input: ParsedOrderInput, now: Date = new Date()) {
  const existing = await Order.findOne({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey }).lean();
  if (existing) return { order: existing, duplicate: true };

  const [account, user] = await Promise.all([
    Account.findById(ctx.accountId).lean(),
    User.findById(ctx.userId).select({ name: 1, phone: 1 }).lean(),
  ]);
  if (!account || !user) throw new HttpError(401, "נדרשת התחברות");

  // Merge repeated lines of the same product.
  const quantities = new Map<string, number>();
  for (const item of input.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  const productIds = [...quantities.keys()].map((id) => new Types.ObjectId(id));
  const products = await Product.find({ _id: { $in: productIds }, accountId: ctx.accountId }).lean();
  if (products.length !== productIds.length) {
    throw new HttpError(409, "חלק מהמוצרים בסל כבר לא קיימים. נא לרענן את הסל.");
  }

  const supplierIds = [...new Set(products.map((p) => p.supplierId.toString()))];
  const suppliers = await Supplier.find({
    _id: { $in: supplierIds.map((id) => new Types.ObjectId(id)) },
    accountId: ctx.accountId,
    archivedAt: null,
  }).lean();
  if (suppliers.length !== supplierIds.length) {
    throw new HttpError(409, "אחד הספקים בסל הוסר. נא לרענן את הסל.");
  }

  const vatRate = account.vatRate;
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
          const quantity = quantities.get(p._id.toString()) ?? 0;
          const line = { unitPrice: p.price, quantity, priceIncludesVat: p.priceIncludesVat };
          return {
            productId: p._id,
            name: p.name,
            unit: p.unit,
            packSize: p.packSize,
            sku: p.sku,
            category: p.category,
            imageUrl: p.imageUrl,
            emoji: p.emoji,
            ...line,
            lineTotal: lineTotal(line),
          };
        });
      const totals = computeTotals(items, vatRate, supplier.deliveryFee);
      const requestedDeliveryDate = options?.requestedDeliveryDate ?? "";
      const notes = options?.notes ?? "";
      const messageText = buildSupplierOrderMessage({
        businessName: account.businessName,
        orderNumber,
        createdAt: now,
        contactName: user.name,
        contactPhone: user.phone,
        deliveryAddress: input.deliveryAddress,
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
      businessName: account.businessName,
      deliveryAddress: input.deliveryAddress,
      generalNotes: input.generalNotes ?? "",
      vatRate,
      supplierOrders,
      itemCount: quantities.size,
      net: totals.net,
      vat: totals.vat,
      total: totals.total,
      createdAt: now,
    });

    await Product.bulkWrite(
      products.map((p) => ({
        updateOne: {
          filter: { _id: p._id, accountId: ctx.accountId },
          update: { $inc: { orderCount: 1 }, $set: { lastOrderedAt: now } },
        },
      })),
    );

    return { order: order.toObject(), duplicate: false };
  } catch (error) {
    // Two requests with the same key at the same time: return the order that won.
    if ((error as { code?: number }).code === 11000) {
      const winner = await Order.findOne({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey }).lean();
      if (winner) return { order: winner, duplicate: true };
    }
    throw error;
  }
}

export async function updateSupplierOrderStatus(
  ctx: AuthContext,
  orderId: string,
  supplierId: string,
  status: SupplierOrderStatus,
  note = "",
) {
  const now = new Date();
  const set: Record<string, unknown> = { "supplierOrders.$.status": status };
  if (status === "sent") set["supplierOrders.$.sentAt"] = now;
  const order = await Order.findOneAndUpdate(
    {
      _id: new Types.ObjectId(orderId),
      accountId: ctx.accountId,
      "supplierOrders.supplierId": new Types.ObjectId(supplierId),
    },
    {
      $set: set,
      $push: { "supplierOrders.$.statusHistory": { status, at: now, by: ctx.userId, note } },
    },
    { returnDocument: "after" },
  ).lean();
  if (!order) throw notFound("ההזמנה");
  return order;
}
