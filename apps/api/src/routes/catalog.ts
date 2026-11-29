import type { FastifyInstance } from "fastify";
import { auth } from "../lib/auth.ts";
import { toClient } from "../lib/serialize.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";

/**
 * The full personal catalog of the business in one response: active suppliers and their products.
 * A business has hundreds of products, so the client keeps it all and searches locally (fast).
 */
export async function catalogRoutes(app: FastifyInstance) {
  app.get("/api/catalog", async (request) => {
    const { accountId } = auth(request);
    const suppliers = await Supplier.find({ accountId, archivedAt: null }).sort({ name: 1 }).lean();
    const products = await Product.find({
      accountId,
      supplierId: { $in: suppliers.map((s) => s._id) },
    })
      .sort({ category: 1, name: 1 })
      .lean();
    return { suppliers: toClient(suppliers), products: toClient(products) };
  });
}
