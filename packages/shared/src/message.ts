import { unitMeta } from "./constants.ts";
import { formatDate, formatDeliveryLong } from "./dates.ts";
import { formatILS, formatQty, formatVatRate, lineTotal, type Totals } from "./money.ts";
import { formatPhone } from "./phone.ts";

export interface SupplierMessageInput {
  businessName: string;
  orderNumber: number;
  createdAt: Date | string;
  contactName: string;
  contactPhone: string;
  deliveryAddress: string;
  requestedDeliveryDate?: string;
  /** Fixed notes for every order to this supplier. */
  standingNotes?: string;
  /** Notes for this supplier in this order. */
  supplierNotes?: string;
  /** Notes for all suppliers in this order. */
  generalNotes?: string;
  vatRate: number;
  items: {
    name: string;
    unit: string;
    packSize: number;
    sku: string;
    unitPrice: number;
    priceIncludesVat: boolean;
    quantity: number;
  }[];
  totals: Totals;
}

/**
 * The WhatsApp message that one supplier gets (spec section 11).
 * WhatsApp shows *text* as bold.
 */
export function buildSupplierOrderMessage(input: SupplierMessageInput): string {
  const lines: string[] = [];
  lines.push(`📦 *הזמנה חדשה – ${input.businessName}*`, "");
  lines.push(`מספר הזמנה: ${input.orderNumber}`);
  lines.push(`תאריך: ${formatDate(input.createdAt)}`, "");
  lines.push("*פירוט ההזמנה:*", "");

  input.items.forEach((item, index) => {
    const unit = unitMeta(item.unit);
    const unitSuffix = unit.id === "unit" ? "" : ` – ${unit.label}`;
    const pack = item.packSize > 1 ? ` (${formatQty(item.packSize)} יח׳)` : "";
    lines.push(`${index + 1}. ${item.name}${unitSuffix}${pack}`);
    if (item.sku) lines.push(`מק״ט: ${item.sku}`);
    lines.push(`כמות: ${formatQty(item.quantity)}`);
    const vatNote = item.priceIncludesVat ? " (כולל מע״מ)" : "";
    lines.push(`מחיר ל${unit.label}: ${formatILS(item.unitPrice)}${vatNote}`);
    lines.push(`סה״כ: ${formatILS(lineTotal(item))}`, "");
  });

  if (input.totals.deliveryFee > 0) {
    lines.push(`דמי משלוח: ${formatILS(input.totals.deliveryFee)}`);
  }
  lines.push(`סה״כ לפני מע״מ: ${formatILS(input.totals.net)}`);
  lines.push(`מע״מ (${formatVatRate(input.vatRate)}): ${formatILS(input.totals.vat)}`);
  lines.push(`*סה״כ כולל מע״מ: ${formatILS(input.totals.total)}*`, "");

  lines.push(`כתובת אספקה: ${input.deliveryAddress}`);
  if (input.requestedDeliveryDate) {
    lines.push(`מועד אספקה מבוקש: ${formatDeliveryLong(input.requestedDeliveryDate)}`);
  }
  const notes = [input.standingNotes, input.supplierNotes, input.generalNotes]
    .map((n) => n?.trim())
    .filter(Boolean);
  if (notes.length > 0) lines.push(`הערות: ${notes.join(" | ")}`);
  lines.push(`איש קשר: ${input.contactName} · ${formatPhone(input.contactPhone)}`, "");

  lines.push("נא לאשר את קבלת ההזמנה. תודה! 🙏");
  return lines.join("\n");
}
