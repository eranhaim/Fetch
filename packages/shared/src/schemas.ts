import { z } from "zod";
import {
  BUSINESS_TYPE_IDS,
  SUPPLIER_CATEGORY_IDS,
  SUPPLIER_ORDER_STATUS_IDS,
  UNIT_IDS,
} from "./constants.ts";
import { normalizePhone } from "./phone.ts";

const PHONE_ERROR = "מספר טלפון לא תקין";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "מזהה לא תקין");

const text = (max: number) => z.string().trim().max(max, `עד ${max} תווים`);

const phone = z
  .string()
  .trim()
  .min(1, "נא להזין מספר טלפון")
  .refine((v) => normalizePhone(v) !== null, PHONE_ERROR)
  .transform((v) => normalizePhone(v) as string);

const optionalPhone = z
  .string()
  .trim()
  .refine((v) => v === "" || normalizePhone(v) !== null, PHONE_ERROR)
  .transform((v) => (v ? (normalizePhone(v) as string) : ""));

const email = z.string().trim().toLowerCase().pipe(z.email("כתובת אימייל לא תקינה"));

/** Money in agorot. */
const agorot = z.number().int("סכום לא תקין").min(0, "סכום לא תקין").max(100_000_000, "סכום גבוה מדי");

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "שעה לא תקינה");

/** Only our own uploads or https images. */
const imageUrl = text(500).refine(
  (v) => v === "" || v.startsWith("/uploads/") || v.startsWith("https://"),
  "כתובת תמונה לא תקינה",
);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "תאריך לא תקין");

// ── Auth and account ────────────────────────────────────────────────

export const registerSchema = z.object({
  businessName: text(80).min(2, "נא להזין את שם העסק"),
  ownerName: text(80).min(2, "נא להזין את שם בעל העסק"),
  businessType: z.enum(BUSINESS_TYPE_IDS, "נא לבחור סוג עסק"),
  phone,
  email,
  deliveryAddress: text(200).min(3, "נא להזין כתובת למשלוחים"),
  taxId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{8,9}$/.test(v), "מספר עוסק / ח.פ. צריך 8–9 ספרות"),
  password: z.string().min(8, "הסיסמה צריכה לפחות 8 תווים").max(128, "הסיסמה ארוכה מדי"),
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "נא להזין אימייל או טלפון"),
  password: z.string().min(1, "נא להזין סיסמה"),
});
export type LoginInput = z.input<typeof loginSchema>;

export const accountUpdateSchema = registerSchema
  .omit({ password: true })
  .extend({ vatRate: z.number().min(0, "שיעור לא תקין").max(0.5, "שיעור לא תקין"), logoUrl: imageUrl })
  .partial();
export type AccountUpdateInput = z.input<typeof accountUpdateSchema>;

// ── Platform admin ──────────────────────────────────────────────────

export const adminLoginSchema = z.object({
  /** Empty = sign in as the root admin with ADMIN_PASSWORD. */
  email: z.string().trim().toLowerCase().optional(),
  password: z.string().min(1, "נא להזין סיסמה"),
});

export const adminCreateSchema = z.object({
  name: text(80).min(2, "נא להזין שם"),
  email,
  password: z.string().min(8, "הסיסמה צריכה לפחות 8 תווים").max(128),
});
export type AdminCreateInput = z.input<typeof adminCreateSchema>;

export const adminBusinessCreateSchema = registerSchema.extend({ logoUrl: imageUrl.optional() });
export type AdminBusinessCreateInput = z.input<typeof adminBusinessCreateSchema>;

export const adminBusinessUpdateSchema = accountUpdateSchema.extend({ status: z.enum(["active", "suspended"]).optional() });
export type AdminBusinessUpdateInput = z.input<typeof adminBusinessUpdateSchema>;

export const setPasswordSchema = z.object({
  password: z.string().min(8, "הסיסמה צריכה לפחות 8 תווים").max(128),
});

// ── Suppliers ───────────────────────────────────────────────────────

export const supplierUpdateSchema = z
  .object({
    name: text(80).min(1, "נא להזין שם ספק"),
    category: z.enum(SUPPLIER_CATEGORY_IDS),
    contactName: text(80),
    whatsappPhone: optionalPhone,
    phone: optionalPhone,
    minOrder: agorot,
    deliveryDays: z.array(z.number().int().min(0).max(6)).max(7),
    orderCutoffTime: z.union([z.literal(""), time]),
    deliveryFee: agorot,
    paymentTerms: text(120),
    orderNotes: text(500),
    logoUrl: imageUrl,
    coverUrl: imageUrl,
  })
  .partial();
export const supplierCreateSchema = supplierUpdateSchema.required({ name: true });
export type SupplierInput = z.input<typeof supplierCreateSchema>;

// ── Products ────────────────────────────────────────────────────────

export const productUpdateSchema = z
  .object({
    supplierId: objectId,
    name: text(120).min(1, "נא להזין שם מוצר"),
    description: text(500),
    category: text(60),
    unit: z.enum(UNIT_IDS),
    packSize: z.number().positive("כמות לא תקינה").max(100_000),
    step: z.number().positive("כמות לא תקינה").max(100_000),
    price: agorot,
    priceIncludesVat: z.boolean(),
    sku: text(60),
    notes: text(500),
    imageUrl,
    emoji: text(16),
    favorite: z.boolean(),
    hidden: z.boolean(),
  })
  .partial();
export const productCreateSchema = productUpdateSchema.required({
  supplierId: true,
  name: true,
  price: true,
});
export type ProductInput = z.input<typeof productCreateSchema>;

// ── Orders ──────────────────────────────────────────────────────────

export const orderCreateSchema = z.object({
  /** A key that the client makes once per checkout. The same key never creates two orders. */
  idempotencyKey: z.string().min(8).max(100),
  items: z
    .array(
      z.object({
        productId: objectId,
        quantity: z.number().positive("כמות לא תקינה").max(100_000),
      }),
    )
    .min(1, "הסל ריק")
    .max(1000),
  deliveryAddress: text(200).min(2, "נא להזין כתובת אספקה"),
  generalNotes: text(1000).optional(),
  suppliers: z
    .array(
      z.object({
        supplierId: objectId,
        requestedDeliveryDate: z.union([z.literal(""), isoDate]).optional(),
        notes: text(1000).optional(),
      }),
    )
    .max(200)
    .optional(),
});
export type OrderCreateInput = z.input<typeof orderCreateSchema>;

export const supplierOrderStatusSchema = z.object({
  status: z.enum(SUPPLIER_ORDER_STATUS_IDS),
  note: text(300).optional(),
});

export const orderListQuerySchema = z.object({
  supplierId: objectId.optional(),
  status: z.enum(SUPPLIER_ORDER_STATUS_IDS).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

// ── Import (Excel / CSV) ────────────────────────────────────────────

export const importRowSchema = z.object({
  supplierName: text(80).optional(),
  supplierPhone: z.string().max(40).optional(),
  supplierCategory: text(60).optional(),
  name: text(120).optional(),
  price: agorot.optional(),
  unit: z.enum(UNIT_IDS).optional(),
  packSize: z.number().positive().max(100_000).optional(),
  sku: text(60).optional(),
  category: text(60).optional(),
  description: text(500).optional(),
  priceIncludesVat: z.boolean().optional(),
});
export type ImportRow = z.input<typeof importRowSchema>;

export const importSchema = z.object({
  /** When set, all rows go to this supplier and the supplier columns are ignored. */
  targetSupplierId: objectId.optional(),
  rows: z.array(importRowSchema).min(1, "הקובץ ריק").max(5000, "עד 5,000 שורות בקובץ"),
});
export type ImportInput = z.input<typeof importSchema>;

// ── Price list (AI import) ──────────────────────────────────────────

export const priceListApplySchema = z.object({
  /** Products to create or update. `productId` set = update. */
  items: z
    .array(
      z.object({
        productId: objectId.optional(),
        supplierId: objectId.optional(),
        /** Only for the Fetch team: a supplier that does not exist yet is created by name. */
        supplierName: text(80).optional(),
        name: text(120).min(1),
        price: agorot,
        priceIncludesVat: z.boolean().optional(),
        unit: z.enum(UNIT_IDS).optional(),
        packSize: z.number().positive().max(100_000).optional(),
        sku: text(60).optional(),
        category: text(60).optional(),
      }),
    )
    .max(5000),
  deleteProductIds: z.array(objectId).max(5000).default([]),
});
export type PriceListApplyInput = z.input<typeof priceListApplySchema>;

// ── Order changes ───────────────────────────────────────────────────

/** New quantities for lines of one supplier part. Only decreases; 0 removes the line. */
export const orderItemsUpdateSchema = z.object({
  items: z.array(z.object({ productId: objectId, quantity: z.number().min(0).max(100_000) })).min(1).max(1000),
});

// ── Invoices ────────────────────────────────────────────────────────

export const monthKey = z.string().regex(/^\d{4}-\d{2}$/, "חודש לא תקין");

export const invoiceUpdateSchema = z.object({
  supplierId: z.union([objectId, z.literal("")]).optional(),
  month: monthKey.optional(),
  note: text(300).optional(),
});

export const trendQuerySchema = z.object({
  months: z.coerce.number().int().refine((m) => [1, 3, 6, 12].includes(m), "טווח לא תקין").default(3),
});

// ── Employees ───────────────────────────────────────────────────────

export const employeeCreateSchema = z.object({
  name: text(80).min(2, "נא להזין שם"),
  phone,
  email: z.union([z.literal(""), z.string().trim().toLowerCase().pipe(z.email("כתובת אימייל לא תקינה"))]).optional(),
  password: z.string().min(8, "הסיסמה צריכה לפחות 8 תווים").max(128),
});
export type EmployeeCreateInput = z.input<typeof employeeCreateSchema>;
