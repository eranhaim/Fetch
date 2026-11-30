import {
  adminBusinessCreateSchema,
  adminBusinessUpdateSchema,
  adminCreateSchema,
  adminLoginSchema,
  israelNow,
  objectId,
  setPasswordSchema,
  TIME_ZONE,
} from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { Types } from "mongoose";
import { z } from "zod";
import { admin, audit, endAdminSession, isRootPassword, requireAdmin, startAdminSession } from "../lib/adminAuth.ts";
import { burnPasswordCheck, hashPassword, startSession, verifyPassword } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { saveImage } from "../lib/storage.ts";
import { enqueuePhotoSearch } from "../lib/photos.ts";
import { Account } from "../models/account.ts";
import { Admin, AuditLog } from "../models/admin.ts";
import { Order } from "../models/order.ts";
import { Product } from "../models/product.ts";
import { Session } from "../models/session.ts";
import { Supplier } from "../models/supplier.ts";
import { User } from "../models/user.ts";

const idParams = z.object({ id: objectId });
const loginLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

/** Sums per account, for the businesses list. */
async function accountStats(accountIds: Types.ObjectId[]) {
  const [suppliers, products, orders, owners] = await Promise.all([
    Supplier.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { accountId: { $in: accountIds }, archivedAt: null } }, { $group: { _id: "$accountId", n: { $sum: 1 } } }]),
    Product.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { accountId: { $in: accountIds } } }, { $group: { _id: "$accountId", n: { $sum: 1 } } }]),
    Order.aggregate<{ _id: Types.ObjectId; n: number; total: number; last: Date }>([
      { $match: { accountId: { $in: accountIds } } },
      { $group: { _id: "$accountId", n: { $sum: 1 }, total: { $sum: "$total" }, last: { $max: "$createdAt" } } },
    ]),
    User.find({ accountId: { $in: accountIds }, role: "owner" }).select({ accountId: 1, lastLoginAt: 1 }).lean(),
  ]);
  const byId = <T extends { _id: Types.ObjectId }>(rows: T[]) => new Map(rows.map((r) => [r._id.toString(), r]));
  return { suppliers: byId(suppliers), products: byId(products), orders: byId(orders), owners: new Map(owners.map((u) => [u.accountId.toString(), u])) };
}

export async function adminRoutes(app: FastifyInstance) {
  app.post("/api/admin/login", { config: loginLimit }, async (request, reply) => {
    const { email, password } = adminLoginSchema.parse(request.body);
    if (!email) {
      if (!isRootPassword(password)) throw new HttpError(401, "סיסמה שגויה");
      await startAdminSession(reply, { adminId: null, name: "מנהל ראשי" });
      return { name: "מנהל ראשי", isRoot: true };
    }
    const found = await Admin.findOne({ email }).lean();
    if (!found) {
      await burnPasswordCheck(password);
      throw new HttpError(401, "פרטי ההתחברות שגויים");
    }
    if (!(await verifyPassword(password, found.passwordHash))) throw new HttpError(401, "פרטי ההתחברות שגויים");
    await Admin.updateOne({ _id: found._id }, { $set: { lastLoginAt: new Date() } });
    await startAdminSession(reply, { adminId: found._id, name: found.name });
    return { name: found.name, isRoot: false };
  });

  app.post("/api/admin/logout", async (request, reply) => {
    await endAdminSession(request, reply);
    return reply.status(204).send();
  });

  await app.register(async (secured) => {
    secured.addHook("preHandler", requireAdmin);

    secured.get("/api/admin/me", async (request) => {
      const ctx = admin(request);
      return { name: ctx.name, isRoot: ctx.adminId === null };
    });

    secured.get("/api/admin/overview", async () => {
      const monthKey = israelNow().iso.slice(0, 7);
      const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const [businesses, active, allTime, month, pending] = await Promise.all([
        Account.countDocuments(),
        Order.distinct("accountId", { createdAt: { $gte: since30 } }),
        Order.countDocuments(),
        Order.aggregate<{ n: number; total: number }>([
          { $match: { createdAt: { $gte: new Date(Date.now() - 32 * 24 * 60 * 60 * 1000) } } },
          { $addFields: { month: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: TIME_ZONE } } } },
          { $match: { month: monthKey } },
          { $group: { _id: null, n: { $sum: 1 }, total: { $sum: "$total" } } },
        ]),
        Order.countDocuments({ "supplierOrders.status": { $in: ["pending_send", "failed"] }, createdAt: { $gte: since30 } }),
      ]);
      return {
        businesses,
        activeBusinesses: active.length,
        ordersAllTime: allTime,
        ordersThisMonth: month[0]?.n ?? 0,
        totalThisMonth: month[0]?.total ?? 0,
        pendingSends: pending,
      };
    });

    secured.get("/api/admin/businesses", async () => {
      const accounts = await Account.find().sort({ createdAt: -1 }).lean();
      const stats = await accountStats(accounts.map((a) => a._id));
      return {
        businesses: accounts.map((a) => {
          const id = a._id.toString();
          const orders = stats.orders.get(id);
          return {
            ...toClient<Record<string, unknown>>(a),
            status: a.status,
            suppliers: stats.suppliers.get(id)?.n ?? 0,
            products: stats.products.get(id)?.n ?? 0,
            orders: orders?.n ?? 0,
            ordersTotal: orders?.total ?? 0,
            lastOrderAt: orders?.last?.toISOString() ?? null,
            lastLoginAt: stats.owners.get(id)?.lastLoginAt?.toISOString() ?? null,
          };
        }),
      };
    });

    /** The team opens an account for a new business (spec section 17). */
    secured.post("/api/admin/businesses", async (request, reply) => {
      const input = adminBusinessCreateSchema.parse(request.body);
      const taken = await User.exists({ $or: [{ email: input.email }, { phone: input.phone }] });
      if (taken) throw new HttpError(409, "כבר קיים משתמש עם האימייל או הטלפון האלה");
      const account = await Account.create({
        businessName: input.businessName,
        ownerName: input.ownerName,
        businessType: input.businessType,
        phone: input.phone,
        email: input.email,
        deliveryAddress: input.deliveryAddress,
        taxId: input.taxId,
        logoUrl: input.logoUrl ?? "",
      });
      await User.create({
        accountId: account._id,
        name: input.ownerName,
        email: input.email,
        phone: input.phone,
        passwordHash: await hashPassword(input.password),
        role: "owner",
      });
      await audit(request, "business.create", { type: "account", id: account._id.toString(), details: input.businessName });
      return reply.status(201).send({ business: toClient(account.toObject()) });
    });

    secured.get("/api/admin/businesses/:id", async (request) => {
      const { id } = idParams.parse(request.params);
      const account = await Account.findById(id).lean();
      if (!account) throw notFound("העסק");
      const [owner, suppliers, orders, stats] = await Promise.all([
        User.findOne({ accountId: account._id, role: "owner" }).select({ name: 1, email: 1, phone: 1, lastLoginAt: 1 }).lean(),
        Supplier.find({ accountId: account._id, archivedAt: null }).select({ name: 1, category: 1, logoUrl: 1, whatsappPhone: 1 }).sort({ name: 1 }).lean(),
        Order.find({ accountId: account._id }).sort({ createdAt: -1 }).limit(20).select({ number: 1, createdAt: 1, total: 1, "supplierOrders.supplierName": 1, "supplierOrders.status": 1 }).lean(),
        accountStats([account._id]),
      ]);
      return {
        business: { ...toClient<Record<string, unknown>>(account), status: account.status, products: stats.products.get(id)?.n ?? 0 },
        owner: owner ? toClient(owner) : null,
        suppliers: toClient(suppliers),
        orders: toClient(orders),
      };
    });

    secured.patch("/api/admin/businesses/:id", async (request) => {
      const { id } = idParams.parse(request.params);
      const input = adminBusinessUpdateSchema.parse(request.body);
      const account = await Account.findByIdAndUpdate(id, { $set: input }, { returnDocument: "after" }).lean();
      if (!account) throw notFound("העסק");
      if (input.status === "suspended") await Session.deleteMany({ accountId: account._id });
      await audit(request, input.status ? `business.${input.status}` : "business.update", { type: "account", id, details: Object.keys(input).join(", ") });
      return { business: toClient(account) };
    });

    secured.post("/api/admin/businesses/:id/password", async (request) => {
      const { id } = idParams.parse(request.params);
      const { password } = setPasswordSchema.parse(request.body);
      const owner = await User.findOneAndUpdate({ accountId: id, role: "owner" }, { $set: { passwordHash: await hashPassword(password) } });
      if (!owner) throw notFound("בעל העסק");
      await Session.deleteMany({ userId: owner._id });
      await audit(request, "business.set_password", { type: "account", id });
      return { ok: true };
    });

    /** Opens the business app as the owner, so the team can build the catalog. Logged. */
    secured.post("/api/admin/businesses/:id/impersonate", async (request, reply) => {
      const { id } = idParams.parse(request.params);
      const owner = await User.findOne({ accountId: id, role: "owner" }).lean();
      if (!owner) throw notFound("בעל העסק");
      await startSession(request, reply, owner, { impersonatedBy: admin(request).name });
      await audit(request, "business.impersonate", { type: "account", id });
      return { ok: true };
    });

    /** Web photo search for all products of a business that have no photo. */
    secured.post("/api/admin/businesses/:id/find-photos", async (request) => {
      const { id } = idParams.parse(request.params);
      const missing = await Product.find({ accountId: id, imageUrl: "" }).select({ _id: 1 }).lean();
      const queued = await enqueuePhotoSearch(missing.map((p) => p._id.toString()));
      await audit(request, "business.find_photos", { type: "account", id, details: String(queued) });
      return { queued };
    });

    secured.post("/api/admin/uploads", async (request) => {
      const file = await request.file();
      if (!file || !file.mimetype.startsWith("image/")) throw new HttpError(400, "ניתן להעלות תמונות בלבד");
      return { url: await saveImage("admin", await file.toBuffer()) };
    });

    // ── Admins ──
    secured.get("/api/admin/admins", async () => {
      const admins = await Admin.find().sort({ createdAt: 1 }).lean();
      return { admins: toClient(admins) };
    });

    secured.post("/api/admin/admins", async (request, reply) => {
      const input = adminCreateSchema.parse(request.body);
      if (await Admin.exists({ email: input.email })) throw new HttpError(409, "כבר קיים מנהל עם האימייל הזה");
      const created = await Admin.create({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password), createdBy: admin(request).name });
      await audit(request, "admin.create", { type: "admin", id: created._id.toString(), details: input.email });
      return reply.status(201).send({ admin: toClient(created.toObject()) });
    });

    secured.delete("/api/admin/admins/:id", async (request, reply) => {
      const { id } = idParams.parse(request.params);
      if (admin(request).adminId?.toString() === id) throw new HttpError(400, "אי אפשר למחוק את עצמך");
      const removed = await Admin.findByIdAndDelete(id).lean();
      if (!removed) throw notFound("המנהל");
      await audit(request, "admin.delete", { type: "admin", id, details: removed.email });
      return reply.status(204).send();
    });

    secured.get("/api/admin/audit", async () => {
      const entries = await AuditLog.find().sort({ createdAt: -1 }).limit(300).lean();
      return { entries: toClient(entries) };
    });
  });
}
