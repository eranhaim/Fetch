import {
  objectId,
  priceListApplySchema,
  shekelsToAgorot,
  type PriceListChange,
  type PriceListPreview,
  type PriceListResult,
} from "@fetch/shared";
import type { FastifyInstance } from "fastify";
import { Types } from "mongoose";
import { extractPriceList } from "../lib/ai.ts";
import { auth } from "../lib/auth.ts";
import { HttpError } from "../lib/errors.ts";
import { enqueuePhotoSearch } from "../lib/photos.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";

const MAX_LINES = 4000;

export const normalizeName = (value: string) =>
  value
    .toLowerCase()
    .replace(/[״"׳'`]/g, "")
    .replace(/[^\p{L}\p{N}%.]+/gu, " ")
    .trim();

/** Spreadsheet → text lines per sheet ("row N: a | b | c"). */
async function readSheets(buffer: Buffer): Promise<{ name: string; lines: string[] }[]> {
  const XLSX = await import("xlsx");
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", codepage: 65001 });
  } catch {
    throw new HttpError(400, "לא הצלחנו לפתוח את הקובץ. נסו Excel או CSV.");
  }
  return workbook.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name]!, { header: 1, defval: "", raw: false, blankrows: false });
    const lines = rows
      .map((row, i) => {
        const cells = row.map((c) => String(c ?? "").replace(/\s+/g, " ").trim());
        return cells.some(Boolean) ? `row ${i + 1}: ${cells.join(" | ")}` : null;
      })
      .filter((l): l is string => l !== null);
    return { name, lines };
  }).filter((s) => s.lines.length > 0);
}

/**
 * Price list upload (stage 2): Claude reads any layout, then the owner reviews the changes and applies them.
 * Owners manage products and prices; only the Fetch team can create suppliers.
 */
export async function priceListRoutes(app: FastifyInstance) {
  app.post("/api/pricelist/parse", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request) => {
    const ctx = auth(request);
    const file = await request.file({ limits: { fileSize: 5 * 1024 * 1024 } });
    if (!file) throw new HttpError(400, "לא נבחר קובץ");
    if (!/\.(xlsx|xlsm|xls|csv|ods)$/i.test(file.filename)) throw new HttpError(400, "ניתן להעלות קובץ Excel או CSV");
    const targetField = file.fields.targetSupplierId;
    const targetRaw = targetField && !Array.isArray(targetField) && "value" in targetField ? String(targetField.value ?? "") : "";
    const targetId = objectId.safeParse(targetRaw).success ? targetRaw : null;

    const sheets = await readSheets(await file.toBuffer());
    const lineCount = sheets.reduce((n, s) => n + s.lines.length, 0);
    if (lineCount === 0) throw new HttpError(400, "הקובץ ריק");
    if (lineCount > MAX_LINES) throw new HttpError(413, `הקובץ גדול מדי (עד ${MAX_LINES} שורות)`);

    const suppliers = await Supplier.find({ accountId: ctx.accountId, archivedAt: null }).select({ name: 1 }).lean();
    const target = targetId ? suppliers.find((s) => s._id.toString() === targetId) : undefined;
    if (targetId && !target) throw new HttpError(404, "הספק לא נמצא");

    const rows = await extractPriceList(sheets, target ? [] : suppliers.map((s) => s.name));

    const supplierFor = (name: string | null) => {
      if (target) return target;
      if (!name) return suppliers.length === 1 ? suppliers[0] : undefined;
      const n = normalizeName(name);
      return suppliers.find((s) => normalizeName(s.name) === n) ?? suppliers.find((s) => normalizeName(s.name).includes(n) || n.includes(normalizeName(s.name)));
    };

    const products = await Product.find({ accountId: ctx.accountId }).select({ supplierId: 1, name: 1, sku: 1, price: 1, priceIncludesVat: 1 }).lean();
    const changes: PriceListChange[] = [];
    const seen = new Set<string>();
    const matchedProductIds = new Set<string>();
    const suppliersInFile = new Set<string>();

    for (const row of rows) {
      const supplier = supplierFor(row.supplier);
      const price = shekelsToAgorot(row.price);
      // Partners: almost all price lists include VAT, so that is the default when the file does not say.
      const priceIncludesVat = row.price_includes_vat ?? true;
      const base = {
        name: row.name.trim(),
        price,
        priceIncludesVat,
        unit: row.unit ?? undefined,
        packSize: row.pack_size && row.pack_size > 0 ? row.pack_size : undefined,
        sku: row.sku?.trim() || undefined,
        category: row.category?.trim() || undefined,
      };
      if (!supplier) {
        const key = `unknown|${normalizeName(row.supplier ?? "")}|${normalizeName(base.name)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        changes.push({ key, kind: "unknown_supplier", supplierName: row.supplier?.trim() ?? "", ...base });
        continue;
      }
      const supplierId = supplier._id.toString();
      suppliersInFile.add(supplierId);
      const own = products.filter((p) => p.supplierId.toString() === supplierId);
      const match =
        (base.sku && own.find((p) => p.sku && normalizeName(p.sku) === normalizeName(base.sku!))) ||
        own.find((p) => normalizeName(p.name) === normalizeName(base.name));
      const key = match ? `p|${match._id}` : `n|${supplierId}|${normalizeName(base.name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (match) {
        matchedProductIds.add(match._id.toString());
        const same = match.price === price && match.priceIncludesVat === priceIncludesVat;
        changes.push({ key, kind: same ? "same" : "price", productId: match._id.toString(), supplierId, supplierName: supplier.name, oldPrice: match.price, ...base });
      } else {
        changes.push({ key, kind: "new", supplierId, supplierName: supplier.name, ...base });
      }
    }

    const supplierName = new Map(suppliers.map((s) => [s._id.toString(), s.name]));
    const missing = products
      .filter((p) => suppliersInFile.has(p.supplierId.toString()) && !matchedProductIds.has(p._id.toString()))
      .map((p) => ({ productId: p._id.toString(), supplierId: p.supplierId.toString(), supplierName: supplierName.get(p.supplierId.toString()) ?? "", name: p.name, price: p.price }));

    const preview: PriceListPreview = { fileName: file.filename, rowsRead: lineCount, changes, missing };
    return preview;
  });

  app.post("/api/pricelist/apply", async (request) => {
    const ctx = auth(request);
    const input = priceListApplySchema.parse(request.body);
    const suppliers = await Supplier.find({ accountId: ctx.accountId, archivedAt: null }).select({ name: 1 }).lean();
    const supplierIds = new Set(suppliers.map((s) => s._id.toString()));
    const createdSuppliers = new Map<string, Types.ObjectId>();
    const result: PriceListResult = { created: 0, updated: 0, deleted: 0, suppliersCreated: 0 };
    const newIds: string[] = [];
    const now = new Date();

    const ownProducts = await Product.find({ accountId: ctx.accountId }).select({ price: 1, supplierId: 1 }).lean();
    const productById = new Map(ownProducts.map((p) => [p._id.toString(), p]));

    for (const item of input.items) {
      const fields = {
        name: item.name,
        price: item.price,
        ...(item.priceIncludesVat !== undefined && { priceIncludesVat: item.priceIncludesVat }),
        ...(item.unit && { unit: item.unit }),
        ...(item.packSize && { packSize: item.packSize }),
        ...(item.sku && { sku: item.sku }),
        ...(item.category && { category: item.category }),
      };

      if (item.productId) {
        const current = productById.get(item.productId);
        if (!current) continue;
        // An existing product keeps its name and details; the price list changes only the price.
        const set: Record<string, unknown> = { price: item.price, ...(item.priceIncludesVat !== undefined && { priceIncludesVat: item.priceIncludesVat }) };
        if (current.price !== item.price) {
          set.previousPrice = current.price;
          set.priceChangedAt = now;
        }
        await Product.updateOne({ _id: item.productId, accountId: ctx.accountId }, { $set: set });
        result.updated += 1;
        continue;
      }

      let supplierId: Types.ObjectId | undefined;
      if (item.supplierId && supplierIds.has(item.supplierId)) supplierId = new Types.ObjectId(item.supplierId);
      else if (item.supplierName && ctx.managedBy) {
        const key = normalizeName(item.supplierName);
        supplierId = createdSuppliers.get(key);
        if (!supplierId) {
          const created = await Supplier.create({ accountId: ctx.accountId, name: item.supplierName });
          supplierId = created._id;
          createdSuppliers.set(key, supplierId);
          result.suppliersCreated += 1;
        }
      }
      if (!supplierId) continue; // Unknown supplier: only the Fetch team can add it.
      const created = await Product.create({ ...fields, accountId: ctx.accountId, supplierId });
      newIds.push(created._id.toString());
      result.created += 1;
    }

    if (input.deleteProductIds.length > 0) {
      const deleted = await Product.deleteMany({ _id: { $in: input.deleteProductIds }, accountId: ctx.accountId });
      result.deleted = deleted.deletedCount;
    }
    await enqueuePhotoSearch(newIds);
    return result;
  });
}
