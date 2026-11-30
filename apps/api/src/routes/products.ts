import { objectId, productCreateSchema, productUpdateSchema, supplierCategoryMeta } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import type { Types } from "mongoose";
import { z } from "zod";
import { auth } from "../lib/auth.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { enqueuePhotoSearch, findPhotos, saveImageFromUrl } from "../lib/photos.ts";
import { toClient } from "../lib/serialize.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";

const params = z.object({ id: objectId });

async function assertSupplier(accountId: Types.ObjectId, supplierId: string) {
  const exists = await Supplier.exists({ _id: supplierId, accountId, archivedAt: null });
  if (!exists) throw notFound("הספק");
}

export async function productRoutes(app: FastifyInstance) {
  app.post("/api/products", async (request, reply) => {
    const { accountId } = auth(request);
    const input = productCreateSchema.parse(request.body);
    await assertSupplier(accountId, input.supplierId);
    const product = await Product.create({ ...input, accountId });
    if (!product.imageUrl) await enqueuePhotoSearch([product._id.toString()]);
    return reply.status(201).send({ product: toClient(product.toObject()) });
  });

  app.patch("/api/products/:id", async (request) => {
    const { accountId } = auth(request);
    const { id } = params.parse(request.params);
    const input = productUpdateSchema.parse(request.body);
    if (input.supplierId) await assertSupplier(accountId, input.supplierId);

    const current = await Product.findOne({ _id: id, accountId }).select({ price: 1 }).lean();
    if (!current) throw notFound("המוצר");

    const set: Record<string, unknown> = { ...input };
    // Keep the old price so the app can show "the price changed" (spec sections 14 and 16).
    if (input.price !== undefined && input.price !== current.price) {
      set.previousPrice = current.price;
      set.priceChangedAt = new Date();
    }
    const product = await Product.findOneAndUpdate({ _id: id, accountId }, { $set: set }, { returnDocument: "after" }).lean();
    if (!product) throw notFound("המוצר");
    return { product: toClient(product) };
  });

  app.delete("/api/products/:id", async (request, reply) => {
    const { id } = params.parse(request.params);
    const result = await Product.deleteOne({ _id: id, accountId: auth(request).accountId });
    if (result.deletedCount === 0) throw notFound("המוצר");
    return reply.status(204).send();
  });

  /** Searches the web for photos of all products without one (background). */
  app.post("/api/products/photos/find-missing", async (request) => {
    const { accountId } = auth(request);
    const missing = await Product.find({ accountId, imageUrl: "", imageStatus: { $ne: "searching" } }).select({ _id: 1 }).lean();
    return { queued: await enqueuePhotoSearch(missing.map((p) => p._id.toString())) };
  });

  /** Searches now and returns up to 6 photos to choose from. */
  app.post("/api/products/:id/photos/search", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
    const { accountId } = auth(request);
    const { id } = params.parse(request.params);
    const product = await Product.findOne({ _id: id, accountId }).lean();
    if (!product) throw notFound("המוצר");
    const supplier = await Supplier.findById(product.supplierId).select({ category: 1 }).lean();
    const candidates = await findPhotos({ name: product.name, description: product.description, supplier: supplierCategoryMeta(supplier?.category).label, category: product.category });
    await Product.updateOne({ _id: id, accountId }, { $set: { imageCandidates: candidates, ...(product.imageUrl ? {} : { imageUrl: candidates[0] ?? "", imageStatus: candidates.length ? "found" : "failed" }) } });
    return { candidates };
  });

  /** Uses one of the candidates (or any https image URL) as the product photo. */
  app.post("/api/products/:id/photo", async (request) => {
    const { accountId } = auth(request);
    const { id } = params.parse(request.params);
    const { url } = z.object({ url: z.string().min(1).max(2000) }).parse(request.body);
    if (!url.startsWith("/uploads/") && !/^https?:\/\//.test(url)) throw new HttpError(400, "כתובת תמונה לא תקינה");
    const saved = await saveImageFromUrl(url);
    if (!saved) throw new HttpError(422, "לא הצלחנו להוריד את התמונה הזו");
    const product = await Product.findOneAndUpdate({ _id: id, accountId }, { $set: { imageUrl: saved, imageStatus: "found" } }, { returnDocument: "after" }).lean();
    if (!product) throw notFound("המוצר");
    return { product: toClient(product) };
  });
}
