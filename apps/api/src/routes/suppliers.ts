import { objectId, supplierCreateSchema, supplierUpdateSchema } from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireTeam } from "../lib/auth.ts";
import { notFound } from "../lib/errors.ts";
import { toClient } from "../lib/serialize.ts";
import { Supplier } from "../models/supplier.ts";

const params = z.object({ id: objectId });

export async function supplierRoutes(app: FastifyInstance) {
  app.post("/api/suppliers", async (request, reply) => {
    const { accountId } = requireTeam(request);
    const input = supplierCreateSchema.parse(request.body);
    const supplier = await Supplier.create({ ...input, accountId });
    return reply.status(201).send({ supplier: toClient(supplier.toObject()) });
  });

  app.patch("/api/suppliers/:id", async (request) => {
    const { accountId } = requireTeam(request);
    const { id } = params.parse(request.params);
    const input = supplierUpdateSchema.parse(request.body);
    const supplier = await Supplier.findOneAndUpdate(
      { _id: id, accountId, archivedAt: null },
      { $set: input },
      { returnDocument: "after" },
    ).lean();
    if (!supplier) throw notFound("הספק");
    return { supplier: toClient(supplier) };
  });

  /** Soft delete: the supplier and its products leave the catalog; old orders stay. */
  app.delete("/api/suppliers/:id", async (request, reply) => {
    const { id } = params.parse(request.params);
    const result = await Supplier.updateOne(
      { _id: id, accountId: requireTeam(request).accountId, archivedAt: null },
      { $set: { archivedAt: new Date() } },
    );
    if (result.matchedCount === 0) throw notFound("הספק");
    return reply.status(204).send();
  });
}
