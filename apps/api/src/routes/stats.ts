import { TIME_ZONE, addDays, israelNow, trendQuerySchema, type TrendPoint } from "@fetch/shared";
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
      { $match: { "supplierOrders.status": { $nin: ["cancelled", "cancel_pending"] } } },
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

  /** Spending trend for the graph page: daily for 1 month, monthly for 3 / 6 / 12 months, with the previous period. */
  app.get("/api/stats/trend", async (request) => {
    const { accountId } = auth(request);
    const { months } = trendQuerySchema.parse(request.query);
    const today = israelNow().iso;
    const daily = months === 1;
    const MONTHS_HE = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];

    const keys: string[] = [];
    const previousKeys: string[] = [];
    if (daily) {
      for (let i = 29; i >= 0; i--) keys.push(addDays(today, -i));
      for (let i = 59; i >= 30; i--) previousKeys.push(addDays(today, -i));
    } else {
      let [y, m] = today.slice(0, 7).split("-").map(Number) as [number, number];
      const all: string[] = [];
      for (let i = 0; i < months * 2; i++) {
        all.unshift(`${y}-${String(m).padStart(2, "0")}`);
        m -= 1;
        if (m === 0) { m = 12; y -= 1; }
      }
      previousKeys.push(...all.slice(0, months));
      keys.push(...all.slice(months));
    }
    const firstKey = previousKeys[0]!;
    const since = new Date(`${firstKey.length === 7 ? `${firstKey}-01` : firstKey}T00:00:00+02:00`);

    const rows = await Order.aggregate<{ _id: { key: string; supplierId: unknown }; name: string; category: string; total: number; net: number; orders: unknown[] }>([
      { $match: { accountId, createdAt: { $gte: since } } },
      { $addFields: { key: { $dateToString: { format: daily ? "%Y-%m-%d" : "%Y-%m", date: "$createdAt", timezone: TIME_ZONE } } } },
      { $unwind: "$supplierOrders" },
      { $match: { "supplierOrders.status": { $nin: ["cancelled", "cancel_pending"] } } },
      {
        $group: {
          _id: { key: "$key", supplierId: "$supplierOrders.supplierId" },
          name: { $last: "$supplierOrders.supplierName" },
          category: { $last: "$supplierOrders.supplierCategory" },
          total: { $sum: "$supplierOrders.total" },
          net: { $sum: "$supplierOrders.net" },
          orders: { $addToSet: "$_id" },
        },
      },
    ]);

    const current = new Set(keys);
    const previous = new Set(previousKeys);
    const points: TrendPoint[] = keys.map((key) => {
      const [y, m, d] = key.split("-");
      const label = daily ? `${d}.${m}` : `${MONTHS_HE[Number(m) - 1]} ${y!.slice(2)}`;
      const here = rows.filter((r) => r._id.key === key);
      return {
        key,
        label,
        total: here.reduce((s, r) => s + r.total, 0),
        net: here.reduce((s, r) => s + r.net, 0),
        orders: new Set(here.flatMap((r) => r.orders.map(String))).size,
        bySupplier: Object.fromEntries(here.map((r) => [String(r._id.supplierId), r.total])),
      };
    });

    const suppliers = new Map<string, { supplierId: string; name: string; category: string; total: number; previousTotal: number }>();
    for (const r of rows) {
      const id = String(r._id.supplierId);
      const entry = suppliers.get(id) ?? { supplierId: id, name: r.name, category: r.category, total: 0, previousTotal: 0 };
      if (current.has(r._id.key)) entry.total += r.total;
      else if (previous.has(r._id.key)) entry.previousTotal += r.total;
      suppliers.set(id, entry);
    }
    const orderIds = new Set(rows.filter((r) => current.has(r._id.key)).flatMap((r) => r.orders.map(String)));
    return {
      months,
      points,
      suppliers: [...suppliers.values()].filter((s) => s.total > 0 || s.previousTotal > 0).sort((a, b) => b.total - a.total),
      total: points.reduce((s, p) => s + p.total, 0),
      previousTotal: rows.filter((r) => previous.has(r._id.key)).reduce((s, r) => s + r.total, 0),
      orders: orderIds.size,
    };
  });
}
