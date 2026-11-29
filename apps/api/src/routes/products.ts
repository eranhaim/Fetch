import { objectId, productCreateSchema, productUpdateSchema } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import type { Types } from "mongoose";
import { z } from "zod";
import { auth } from "../lib/auth.ts";
import { notFound } from "../lib/errors.ts";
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
}
