import { TIME_ZONE, WEEKDAYS } from "./constants.ts";

/** Dates without time ("delivery dates") use the ISO format "YYYY-MM-DD". */

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The current date and time in Israel. */
export function israelNow(now: Date = new Date()) {
  const parts = Object.fromEntries(partsFormat.formatToParts(now).map((p) => [p.type, p.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return { iso, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function isoToUtcNoon(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function addDays(iso: string, days: number): string {
  const date = isoToUtcNoon(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayOf(iso: string): number {
  return isoToUtcNoon(iso).getUTCDay();
}

export function timeToMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * The first date the supplier can deliver an order that is placed now.
 * After the cut-off time, the order counts as placed tomorrow.
 * Returns null when the supplier has no delivery days.
 */
export function nextDeliveryDate(
  deliveryDays: readonly number[],
  orderCutoffTime: string,
  now: Date = new Date(),
): string | null {
  if (deliveryDays.length === 0) return null;
  const { iso, minutes } = israelNow(now);
  const cutoff = timeToMinutes(orderCutoffTime);
  const firstDay = cutoff !== null && minutes > cutoff ? 2 : 1;
  for (let offset = firstDay; offset < firstDay + 14; offset += 1) {
    const candidate = addDays(iso, offset);
    if (deliveryDays.includes(weekdayOf(candidate))) return candidate;
  }
  return null;
}

/** "2026-12-02" → "יום ד׳ 02.12" */
export function formatDeliveryShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `יום ${WEEKDAYS[weekdayOf(iso)]!.short} ${d}.${m}`;
}

/** "2026-12-02" → "יום רביעי, 02.12.2026" */
export function formatDeliveryLong(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `יום ${WEEKDAYS[weekdayOf(iso)]!.label}, ${d}.${m}.${y}`;
}

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("he-IL", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** → "25.11.2026" */
export function formatDate(value: Date | string): string {
  return dateFormat.format(new Date(value));
}

/** → "25.11.2026, 09:41" */
export function formatDateTime(value: Date | string): string {
  return dateTimeFormat.format(new Date(value));
}
