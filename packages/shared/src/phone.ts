/**
 * Phone numbers are stored in international format without "+" (for example "972501234567"),
 * which is the format that WhatsApp uses.
 */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `972${digits.slice(1)}`;
  if (digits.startsWith("972")) {
    const local = digits.slice(3);
    return local.length === 8 || local.length === 9 ? digits : null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** "972501234567" → "050-1234567" */
export function formatPhone(normalized: string): string {
  if (!normalized) return "";
  if (normalized.startsWith("972")) {
    const local = `0${normalized.slice(3)}`;
    if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3)}`;
    if (local.length === 9) return `${local.slice(0, 2)}-${local.slice(2)}`;
    return local;
  }
  return `+${normalized}`;
}

/** A link that opens WhatsApp with the text ready to send (from the user's own number). */
export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
