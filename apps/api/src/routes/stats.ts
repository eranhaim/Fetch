import { TIME_ZONE, israelNow } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { auth } from "../lib/auth.ts";
import { Order } from "../models/order.ts";

function previousMonthKey(key: string): string {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Spending of this month and last month, from orders (not payments). Cancelled parts do not count. */
export async function statsRoutes(app: FastifyInstance) {
  app.get("/api/stats", async (request) => {
    const { accountId } = auth(request);
    const monthKey = israelNow().iso.slice(0, 7);
    const lastMonthKey = previousMonthKey(monthKey);
    const since = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000);

    const rows = await Order.aggregate<{
      _id: { month: string; supplierId: unknown };
      name: string;
      category: string;
      total: number;
      net: number;
      orders: unknown[];
    }>([
      { $match: { accountId, createdAt: { $gte: since } } },
      { $addFields: { month: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: TIME_ZONE } } } },
      { $match: { month: { $in: [monthKey, lastMonthKey] } } },
      { $unwind: "$supplierOrders" },
      { $match: { "supplierOrders.status": { $ne: "cancelled" } } },
      {
        $group: {
          _id: { month: "$month", supplierId: "$supplierOrders.supplierId" },
          name: { $last: "$supplierOrders.supplierName" },
          category: { $last: "$supplierOrders.supplierCategory" },
          total: { $sum: "$supplierOrders.total" },
          net: { $sum: "$supplierOrders.net" },
          orders: { $addToSet: "$_id" },
        },
      },
    ]);

    const summarize = (key: string) => {
      const monthRows = rows.filter((r) => r._id.month === key);
      const orderIds = new Set(monthRows.flatMap((r) => r.orders.map(String)));
      return {
        key,
        total: monthRows.reduce((s, r) => s + r.total, 0),
        net: monthRows.reduce((s, r) => s + r.net, 0),
        orders: orderIds.size,
      };
    };

    const bySupplier = rows
      .filter((r) => r._id.month === monthKey)
      .map((r) => ({ supplierId: String(r._id.supplierId), name: r.name, category: r.category, total: r.total }))
      .sort((a, b) => b.total - a.total);

    return { month: summarize(monthKey), lastMonth: summarize(lastMonthKey), bySupplier };
  });
}
