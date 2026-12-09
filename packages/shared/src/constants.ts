/** Israeli VAT rate (since January 2025). Each account and each order stores its own rate. */
export const DEFAULT_VAT_RATE = 0.18;

export const TIME_ZONE = "Asia/Jerusalem";

export const BUSINESS_TYPES = [
  { id: "coffee_cart", label: "עגלת קפה", emoji: "☕" },
  { id: "cafe", label: "בית קפה", emoji: "🥐" },
  { id: "restaurant", label: "מסעדה", emoji: "🍽️" },
  { id: "pizzeria", label: "פיצריה", emoji: "🍕" },
  { id: "bar", label: "בר", emoji: "🍸" },
  { id: "bakery", label: "מאפייה / קונדיטוריה", emoji: "🎂" },
  { id: "food_stand", label: "דוכן מזון", emoji: "🌯" },
  { id: "food_truck", label: "פודטראק", emoji: "🚚" },
  { id: "catering", label: "קייטרינג", emoji: "🍱" },
  { id: "minimarket", label: "מינימרקט", emoji: "🛒" },
  { id: "other", label: "אחר", emoji: "🏪" },
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number]["id"];
export const BUSINESS_TYPE_IDS = BUSINESS_TYPES.map((b) => b.id) as unknown as readonly [
  BusinessType,
  ...BusinessType[],
];

export function businessTypeLabel(id: string): string {
  return BUSINESS_TYPES.find((b) => b.id === id)?.label ?? "אחר";
}

/** `colors` = [light, strong] for generated covers when a supplier has no image. */
export const SUPPLIER_CATEGORIES = [
  { id: "dairy", label: "מוצרי חלב", emoji: "🥛", colors: ["#E0EDFF", "#9CC3FF"] },
  { id: "bakery", label: "מאפים ולחמים", emoji: "🥐", colors: ["#FFF3D6", "#FFCF6E"] },
  { id: "coffee", label: "קפה ותה", emoji: "☕", colors: ["#F2E6DA", "#C9A27E"] },
  { id: "drinks", label: "שתייה", emoji: "🥤", colors: ["#FFE5EA", "#FF9DB0"] },
  { id: "alcohol", label: "אלכוהול", emoji: "🍷", colors: ["#F1E7FF", "#C39BFF"] },
  { id: "produce", label: "ירקות ופירות", emoji: "🥬", colors: ["#DDF8E6", "#8FE3AE"] },
  { id: "meat", label: "בשר ועוף", emoji: "🥩", colors: ["#FFE4E1", "#FF9A8F"] },
  { id: "fish", label: "דגים", emoji: "🐟", colors: ["#DDF3FF", "#86CFF5"] },
  { id: "dry", label: "מכולת ויבשים", emoji: "🌾", colors: ["#FFF8D1", "#F7DC6F"] },
  { id: "frozen", label: "קפואים", emoji: "🧊", colors: ["#E5E9FF", "#A8B4FF"] },
  { id: "packaging", label: "אריזות וחד פעמי", emoji: "📦", colors: ["#EEF1F5", "#C5CDD8"] },
  { id: "cleaning", label: "חומרי ניקוי", emoji: "🧽", colors: ["#D9F7FB", "#7EDCEA"] },
  { id: "other", label: "אחר", emoji: "🏪", colors: ["#F2F2F4", "#D2D2D8"] },
] as const;
export type SupplierCategoryId = (typeof SUPPLIER_CATEGORIES)[number]["id"];
export type SupplierCategoryMeta = (typeof SUPPLIER_CATEGORIES)[number];
export const SUPPLIER_CATEGORY_IDS = SUPPLIER_CATEGORIES.map((c) => c.id) as unknown as readonly [
  SupplierCategoryId,
  ...SupplierCategoryId[],
];

export function supplierCategoryMeta(id: string | undefined | null): SupplierCategoryMeta {
  return (
    SUPPLIER_CATEGORIES.find((c) => c.id === id) ??
    SUPPLIER_CATEGORIES[SUPPLIER_CATEGORIES.length - 1]!
  );
}

/** `decimal` = the quantity can have a fraction (for example 2.5 kg). */
export const UNITS = [
  { id: "unit", label: "יחידה", short: "יח׳", decimal: false },
  { id: "kg", label: "קילו", short: "ק״ג", decimal: true },
  { id: "liter", label: "ליטר", short: "ליטר", decimal: true },
  { id: "case", label: "ארגז", short: "ארגז", decimal: false },
  { id: "pack", label: "מארז", short: "מארז", decimal: false },
  { id: "carton", label: "קרטון", short: "קרטון", decimal: false },
  { id: "bottle", label: "בקבוק", short: "בקבוק", decimal: false },
  { id: "tray", label: "מגש", short: "מגש", decimal: false },
  { id: "bag", label: "שק", short: "שק", decimal: false },
  { id: "keg", label: "חבית", short: "חבית", decimal: false },
] as const;
export type UnitId = (typeof UNITS)[number]["id"];
export type UnitMeta = (typeof UNITS)[number];
export const UNIT_IDS = UNITS.map((u) => u.id) as unknown as readonly [UnitId, ...UnitId[]];

export function unitMeta(id: string | undefined | null): UnitMeta {
  return UNITS.find((u) => u.id === id) ?? UNITS[0];
}

/** Israeli week: Sunday (0) is the first day. */
export const WEEKDAYS = [
  { id: 0, short: "א׳", label: "ראשון" },
  { id: 1, short: "ב׳", label: "שני" },
  { id: 2, short: "ג׳", label: "שלישי" },
  { id: 3, short: "ד׳", label: "רביעי" },
  { id: 4, short: "ה׳", label: "חמישי" },
  { id: 5, short: "ו׳", label: "שישי" },
  { id: 6, short: "ש׳", label: "שבת" },
] as const;

export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger";

/** Status of the part of an order that goes to one supplier (spec section 12). */
export const SUPPLIER_ORDER_STATUSES = [
  { id: "awaiting_owner", label: "ממתינה לאישור בעל העסק", tone: "warning" },
  { id: "pending_send", label: "ממתינה לשליחה", tone: "warning" },
  { id: "sent", label: "ההזמנה נשלחה", tone: "info" },
  { id: "received", label: "ההודעה התקבלה", tone: "info" },
  { id: "awaiting_confirmation", label: "ממתינה לאישור הספק", tone: "info" },
  { id: "confirmed", label: "ההזמנה אושרה", tone: "success" },
  { id: "supplied", label: "ההזמנה סופקה", tone: "success" },
  { id: "cancel_pending", label: "ממתינה לאישור ביטול", tone: "warning" },
  { id: "cancelled", label: "ההזמנה בוטלה", tone: "neutral" },
  { id: "failed", label: "תקלה בשליחה", tone: "danger" },
] as const satisfies readonly { id: string; label: string; tone: StatusTone }[];
export type SupplierOrderStatus = (typeof SUPPLIER_ORDER_STATUSES)[number]["id"];
export const SUPPLIER_ORDER_STATUS_IDS = SUPPLIER_ORDER_STATUSES.map(
  (s) => s.id,
) as unknown as readonly [SupplierOrderStatus, ...SupplierOrderStatus[]];

export function supplierOrderStatusMeta(id: string) {
  return SUPPLIER_ORDER_STATUSES.find((s) => s.id === id) ?? SUPPLIER_ORDER_STATUSES[0];
}

/**
 * What the business sees: three main statuses (partners' request), plus "cancelled" and a send failure.
 * The detailed statuses above stay for the bot and the admin.
 */
export const OWNER_STATUSES = [
  { id: "pending", label: "ממתינה לאישור", tone: "warning" },
  { id: "confirmed", label: "אושרה", tone: "info" },
  { id: "supplied", label: "סופקה", tone: "success" },
  { id: "cancelled", label: "בוטלה", tone: "neutral" },
  { id: "failed", label: "תקלה בשליחה", tone: "danger" },
] as const satisfies readonly { id: string; label: string; tone: StatusTone }[];
export type OwnerStatus = (typeof OWNER_STATUSES)[number]["id"];

/** Detailed status → the status the business sees. Also accepts an owner status (returns it as is). */
export function ownerStatus(status: string): OwnerStatus {
  switch (status) {
    case "confirmed":
    case "supplied":
    case "cancelled":
    case "failed":
      return status;
    case "cancel_pending":
      return "cancelled";
    default:
      return "pending";
  }
}

export function ownerStatusMeta(status: string) {
  const id = ownerStatus(status);
  return OWNER_STATUSES.find((s) => s.id === id)!;
}

/** Statuses after which the owner can no longer send the order. */
export const CLOSED_STATUSES: readonly SupplierOrderStatus[] = ["supplied", "cancelled", "cancel_pending"];
