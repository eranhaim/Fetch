import { unitMeta } from "./constants.ts";
import { formatDate, formatDeliveryLong } from "./dates.ts";
import { formatILS, formatQty, formatVatRate, lineTotal, type Totals } from "./money.ts";
import { formatPhone } from "./phone.ts";

/** The business that orders. One Fetch bot number sends for all businesses, so every message names the business clearly. */
export interface MessageSender {
  businessName: string;
  ownerName: string;
  /** The person who placed the order (can be the owner). */
  contactName: string;
  contactPhone: string;
  deliveryAddress: string;
}

export interface SupplierMessageInput extends MessageSender {
  orderNumber: number;
  createdAt: Date | string;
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

export function wazeLink(address: string): string {
  return `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
}

function senderBlock(input: MessageSender): string[] {
  const lines = [`🏪 *${input.businessName}*`, `👤 ${input.ownerName}`];
  if (input.contactName && input.contactName !== input.ownerName) lines.push(`הזמין/ה: ${input.contactName}`);
  lines.push(`📞 ${formatPhone(input.contactPhone)}`);
  lines.push(`📍 ${input.deliveryAddress}`);
  lines.push(`🧭 ניווט: ${wazeLink(input.deliveryAddress)}`);
  return lines;
}

/**
 * The WhatsApp message that one supplier gets (spec section 11).
 * WhatsApp shows *text* as bold.
 */
export function buildSupplierOrderMessage(input: SupplierMessageInput): string {
  const lines: string[] = [];
  lines.push(`📦 *הזמנה חדשה מ${input.businessName}*`, "");
  lines.push(...senderBlock(input), "");
  lines.push(`מספר הזמנה: *${input.orderNumber}*`);
  lines.push(`תאריך: ${formatDate(input.createdAt)}`);
  if (input.requestedDeliveryDate) lines.push(`אספקה מבוקשת: ${formatDeliveryLong(input.requestedDeliveryDate)}`);
  lines.push("", "*פירוט ההזמנה:*", "");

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

  if (input.totals.deliveryFee > 0) lines.push(`דמי משלוח: ${formatILS(input.totals.deliveryFee)}`);
  lines.push(`סה״כ לפני מע״מ: ${formatILS(input.totals.net)}`);
  lines.push(`מע״מ (${formatVatRate(input.vatRate)}): ${formatILS(input.totals.vat)}`);
  lines.push(`*סה״כ כולל מע״מ: ${formatILS(input.totals.total)}*`, "");

  const notes = [input.standingNotes, input.supplierNotes, input.generalNotes].map((n) => n?.trim()).filter(Boolean);
  if (notes.length > 0) lines.push(`הערות: ${notes.join(" | ")}`, "");

  lines.push(`✅ לאישור ההזמנה לחצו *מאשר* בסקר שמתחת להודעה, או השיבו: *מאשר*`);
  lines.push(`_נשלח באמצעות Fetch_`);
  return lines.join("\n");
}

export interface UpdateMessageInput extends MessageSender {
  orderNumber: number;
  /** Lines that changed: newQuantity 0 = removed. */
  changes: { name: string; unit: string; oldQuantity: number; newQuantity: number }[];
  /** The whole supplier part was cancelled. */
  cancelled: boolean;
  totals?: Totals;
}

/** A short message after the owner changes or cancels an order. */
export function buildOrderUpdateMessage(input: UpdateMessageInput): string {
  const lines: string[] = [];
  if (input.cancelled) {
    lines.push(`❌ *ביטול הזמנה ${input.orderNumber} – ${input.businessName}*`, "");
    lines.push("ההזמנה בוטלה. נא לא לספק אותה.", "");
    lines.push("נא לאשר שקיבלתם את הביטול: לחצו *קיבלתי* בסקר, או השיבו: *קיבלתי*", "");
  } else {
    lines.push(`✏️ *עדכון להזמנה ${input.orderNumber} – ${input.businessName}*`, "");
    for (const change of input.changes) {
      const unit = unitMeta(change.unit);
      if (change.newQuantity === 0) lines.push(`• ${change.name}: *הוסר מההזמנה*`);
      else lines.push(`• ${change.name}: ${formatQty(change.oldQuantity)} ← *${formatQty(change.newQuantity)}* ${unit.short}`);
    }
    if (input.totals) lines.push("", `סה״כ מעודכן כולל מע״מ: *${formatILS(input.totals.total)}*`);
    lines.push("");
  }
  lines.push(...senderBlock(input), "");
  lines.push(input.cancelled ? "תודה על ההבנה 🙏" : "✅ לאישור ההזמנה המעודכנת לחצו *מאשר* בסקר, או השיבו: *מאשר*");
  return lines.join("\n");
}

/** Words that mean "approved" in a supplier's reply. */
const APPROVAL = /(^|\s)(מאושר|אושר|אושרה|מאשר|מאשרת|אישור|קיבלתי|התקבל|סגור|בסדר|אוקיי|אוקי|ok|okay|יאללה|👍|✅|👌)(\s|$|[.!])/i;

export function isApprovalText(text: string): boolean {
  return APPROVAL.test(` ${text.trim()} `) || /^[👍✅👌🙏\s]+$/u.test(text.trim());
}

/** A short reminder when the supplier did not answer. */
export function buildReminderMessage(input: { businessName: string; orderNumber: number; cancelling: boolean }): string {
  return input.cancelling
    ? `⏰ *תזכורת – ביטול הזמנה ${input.orderNumber}* (${input.businessName})

ההזמנה בוטלה. נא לאשר: לחצו *קיבלתי* בסקר, או השיבו *קיבלתי*. תודה!`
    : `⏰ *תזכורת – הזמנה ${input.orderNumber}* (${input.businessName})

ההזמנה עדיין מחכה לאישור. לחצו *מאשר* בסקר, או השיבו *מאשר*. תודה!`;
}

/** Invoice and order do not match: a message to the supplier. */
export function buildDiscrepancyMessage(input: { businessName: string; orderNumber: number; lines: string[] }): string {
  return [
    `⚠️ *פער בין ההזמנה לחשבונית – הזמנה ${input.orderNumber}* (${input.businessName})`,
    "",
    ...input.lines.map((l) => `• ${l}`),
    "",
    "נא לבדוק ולעדכן אותנו (זיכוי / השלמה). תודה!",
  ].join("\n");
}
