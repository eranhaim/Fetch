import { addDays, israelNow, type SupplierOrderStatus } from "@fetch/shared";
import { Types } from "mongoose";
import { Order } from "../models/order.ts";

/**
 * "סופקה" is automatic (partners removed the manual button): the supplier's invoice arrived,
 * or the delivery day of an approved order is over.
 */

/** Statuses from which a part can become "supplied" when its invoice arrives. */
const SUPPLIABLE: SupplierOrderStatus[] = ["sent", "received", "awaiting_confirmation", "confirmed"];

export async function markPartSupplied(orderId: Types.ObjectId, supplierId: Types.ObjectId, note: string, from: SupplierOrderStatus[] = SUPPLIABLE): Promise<boolean> {
  const result = await Order.updateOne(
    { _id: orderId },
    {
      $set: { "supplierOrders.$[p].status": "supplied", "supplierOrders.$[p].waitingSince": null, "supplierOrders.$[p].alertAt": null },
      $push: { "supplierOrders.$[p].statusHistory": { status: "supplied", at: new Date(), note } },
    },
    { arrayFilters: [{ "p.supplierId": new Types.ObjectId(supplierId), "p.status": { $in: from } }] },
  );
  return result.modifiedCount > 0;
}

/** Approved parts whose delivery day is over become "supplied". */
export async function markDeliveredParts(now = new Date()): Promise<number> {
  const today = israelNow(now).iso;
  const orders = await Order.find({ "supplierOrders.status": "confirmed", createdAt: { $gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000) } })
    .select({ createdAt: 1, supplierOrders: 1 })
    .limit(500)
    .lean();
  let count = 0;
  for (const order of orders) {
    for (const part of order.supplierOrders) {
      if (part.status !== "confirmed") continue;
      const day = part.requestedDeliveryDate || addDays(israelNow(order.createdAt).iso, 1);
      if (day < today && (await markPartSupplied(order._id, part.supplierId, "סופקה (יום האספקה עבר)", ["confirmed"]))) count++;
    }
  }
  return count;
}
