import {
  addDays,
  objectId,
  orderCreateSchema,
  orderItemsUpdateSchema,
  orderListQuerySchema,
  supplierOrderStatusSchema,
} from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { Types } from "mongoose";
import { z } from "zod";
import { auth, requireTeam } from "../lib/auth.ts";
import { retryOrderSends } from "../lib/whatsapp.ts";
import { notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Order } from "../models/order.ts";
import { cancelOrder, changeSupplierOrderItems, createOrder, decideOrder, updateSupplierOrderStatus } from "../services/orders.ts";

const orderParams = z.object({ id: objectId });
const supplierOrderParams = z.object({ id: objectId, supplierId: objectId });

/** Israel is UTC+2 or UTC+3. A date filter uses the start of the day in Israel (close enough for lists). */
const israelDayStart = (iso: string) => new Date(`${iso}T00:00:00+02:00`);

export async function orderRoutes(app: FastifyInstance) {
  app.post("/api/orders", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const input = orderCreateSchema.parse(request.body);
    const { order, duplicate } = await createOrder(auth(request), input);
    return reply.status(duplicate ? 200 : 201).send({ order: toClient(order), duplicate });
  });

  app.get("/api/orders", async (request) => {
    const query = orderListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = { accountId: auth(request).accountId };
    if (query.supplierId || query.status) {
      filter.supplierOrders = {
        $elemMatch: {
          ...(query.supplierId ? { supplierId: new Types.ObjectId(query.supplierId) } : {}),
          ...(query.status ? { status: query.status } : {}),
        },
      };
    }
    if (query.from || query.to) {
      filter.createdAt = {
        ...(query.from ? { $gte: israelDayStart(query.from) } : {}),
        ...(query.to ? { $lt: israelDayStart(addDays(query.to, 1)) } : {}),
      };
    }
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(query.limit ?? 100)
      .select({ "supplierOrders.messageText": 0, "supplierOrders.statusHistory": 0 })
      .lean();
    return { orders: toClient(orders) };
  });

  app.get("/api/orders/:id", async (request) => {
    const { id } = orderParams.parse(request.params);
    const order = await Order.findOne({ _id: id, accountId: auth(request).accountId }).lean();
    if (!order) throw notFound("ההזמנה");
    return { order: toClient(order) };
  });

  /** Manual status change: only the Fetch team (the bot updates statuses by itself). */
  app.patch("/api/orders/:id/suppliers/:supplierId", async (request) => {
    const { id, supplierId } = supplierOrderParams.parse(request.params);
    const { status, note } = supplierOrderStatusSchema.parse(request.body);
    const order = await updateSupplierOrderStatus(requireTeam(request), id, supplierId, status, note);
    return { order: toClient(order) };
  });

  /** Lower quantities or remove products of one supplier part. */
  app.patch("/api/orders/:id/suppliers/:supplierId/items", async (request) => {
    const { id, supplierId } = supplierOrderParams.parse(request.params);
    const { items } = orderItemsUpdateSchema.parse(request.body);
    const order = await changeSupplierOrderItems(auth(request), id, supplierId, items);
    return { order: toClient(order) };
  });

  /** Cancel one supplier part. */
  app.post("/api/orders/:id/suppliers/:supplierId/cancel", async (request) => {
    const { id, supplierId } = supplierOrderParams.parse(request.params);
    return { order: toClient(await cancelOrder(auth(request), id, supplierId)) };
  });

  /** The owner approves or rejects an employee's order. */
  app.post("/api/orders/:id/approval", async (request) => {
    const { id } = orderParams.parse(request.params);
    const { approve } = z.object({ approve: z.boolean() }).parse(request.body);
    return { order: toClient(await decideOrder(auth(request), id, approve)) };
  });

  /** Cancel the whole order (all open supplier parts). */
  app.post("/api/orders/:id/cancel", async (request) => {
    const { id } = orderParams.parse(request.params);
    return { order: toClient(await cancelOrder(auth(request), id)) };
  });

  /** Send a failed supplier part again. */
  app.post("/api/orders/:id/suppliers/:supplierId/retry", async (request) => {
    const { id, supplierId } = supplierOrderParams.parse(request.params);
    const ctx = auth(request);
    const exists = await Order.exists({ _id: id, accountId: ctx.accountId });
    if (!exists) throw notFound("ההזמנה");
    await retryOrderSends(new Types.ObjectId(id), new Types.ObjectId(supplierId));
    const order = await Order.findById(id).lean();
    return { order: toClient(order) };
  });
}
