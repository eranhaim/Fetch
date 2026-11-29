import {
  SUPPLIER_CATEGORIES,
  importSchema,
  normalizePhone,
  type ImportResult,
  type SupplierCategoryId,
} from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import type { AnyBulkWriteOperation } from "mongoose";
import { Types } from "mongoose";
import { auth } from "../lib/auth.ts";
import { notFound } from "../lib/errors.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";

const norm = (value: string) =>
  value
    .toLowerCase()
    .replace(/[״"׳'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function categoryFromText(value: string | undefined): SupplierCategoryId {
  if (!value) return "other";
  const v = norm(value);
  const match = SUPPLIER_CATEGORIES.find((c) => c.id === v || norm(c.label).includes(v) || v.includes(norm(c.label)));
  return match?.id ?? "other";
}

/**
 * Imports suppliers and products from rows that the client read from an Excel / CSV file.
 * A product with the same SKU (or the same name, when there is no SKU) at the same supplier is updated.
 */
export async function importRoutes(app: FastifyInstance) {
  app.post("/api/import", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
    const { accountId } = auth(request);
    const input = importSchema.parse(request.body);
    const result: ImportResult = { suppliersCreated: 0, productsCreated: 0, productsUpdated: 0, skipped: [] };

    type SupplierRef = { _id: Types.ObjectId; name: string; whatsappPhone: string };
    const suppliers: SupplierRef[] = await Supplier.find({ accountId, archivedAt: null })
      .select({ name: 1, whatsappPhone: 1 })
      .lean();
    const supplierByName = new Map<string, SupplierRef>(suppliers.map((s) => [norm(s.name), s]));

    let targetId: Types.ObjectId | null = null;
    if (input.targetSupplierId) {
      const target = suppliers.find((s) => s._id.toString() === input.targetSupplierId);
      if (!target) throw notFound("הספק");
      targetId = target._id;
    }

    const existing = await Product.find({ accountId }).select({ supplierId: 1, name: 1, sku: 1, price: 1 }).lean();
    const productIndex = new Map<string, { _id: Types.ObjectId; price: number }>();
    for (const p of existing) {
      if (p.sku) productIndex.set(`${p.supplierId}|sku|${norm(p.sku)}`, p);
      productIndex.set(`${p.supplierId}|name|${norm(p.name)}`, p);
    }

    const operations: AnyBulkWriteOperation[] = [];
    const pendingInserts = new Map<string, Record<string, unknown>>();
    const updatedIds = new Set<string>();
    const now = new Date();

    for (const [index, row] of input.rows.entries()) {
      const rowNumber = index + 1;
      let supplierId = targetId;

      if (!supplierId) {
        const supplierName = row.supplierName?.trim();
        if (!supplierName) {
          result.skipped.push({ row: rowNumber, reason: "חסר שם ספק" });
          continue;
        }
        const phone = normalizePhone(row.supplierPhone ?? "") ?? "";
        let supplier = supplierByName.get(norm(supplierName));
        if (!supplier) {
          const created = await Supplier.create({
            accountId,
            name: supplierName,
            category: categoryFromText(row.supplierCategory),
            whatsappPhone: phone,
          });
          supplier = { _id: created._id, name: created.name, whatsappPhone: created.whatsappPhone };
          supplierByName.set(norm(supplierName), supplier);
          result.suppliersCreated += 1;
        } else if (phone && !supplier.whatsappPhone) {
          await Supplier.updateOne({ _id: supplier._id, accountId }, { $set: { whatsappPhone: phone } });
          supplier.whatsappPhone = phone;
        }
        supplierId = supplier._id;
      }

      // A row with a supplier and no product only creates the supplier.
      const name = row.name?.trim();
      if (!name) continue;
      if (row.price === undefined) {
        result.skipped.push({ row: rowNumber, reason: `חסר מחיר ל"${name}"` });
        continue;
      }

      const fields: Record<string, unknown> = { name, price: row.price };
      for (const key of ["unit", "packSize", "sku", "category", "description", "priceIncludesVat"] as const) {
        if (row[key] !== undefined && row[key] !== "") fields[key] = row[key];
      }

      const skuKey = row.sku ? `${supplierId}|sku|${norm(row.sku)}` : null;
      const nameKey = `${supplierId}|name|${norm(name)}`;
      const match = (skuKey && productIndex.get(skuKey)) || productIndex.get(nameKey);

      if (match) {
        const set: Record<string, unknown> = { ...fields };
        if (row.price !== match.price) {
          set.previousPrice = match.price;
          set.priceChangedAt = now;
        }
        operations.push({ updateOne: { filter: { _id: match._id, accountId }, update: { $set: set } } });
        if (!updatedIds.has(match._id.toString())) {
          updatedIds.add(match._id.toString());
          result.productsUpdated += 1;
        }
        continue;
      }

      const pendingKey = skuKey ?? nameKey;
      const pending = pendingInserts.get(pendingKey);
      if (pending) {
        Object.assign(pending, fields); // The same product twice in one file: the last row wins.
      } else {
        const document = { accountId, supplierId, ...fields };
        pendingInserts.set(pendingKey, document);
        result.productsCreated += 1;
      }
    }

    for (const document of pendingInserts.values()) operations.push({ insertOne: { document } });
    if (operations.length > 0) await Product.bulkWrite(operations as never, { ordered: false });

    return result;
  });
}
