/**
 * All money values are integers in agorot (1 ₪ = 100 agorot) to prevent floating point errors.
 * Quantities can have fractions (for example 2.5 kg).
 */

export function shekelsToAgorot(shekels: number): number {
  return Math.round(shekels * 100);
}

export function agorotToShekels(agorot: number): number {
  return agorot / 100;
}

const ilsWhole = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const ilsFraction = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 21600 → "216 ₪", 5148 → "51.48 ₪" */
export function formatILS(agorot: number): string {
  const value = agorot / 100;
  return (agorot % 100 === 0 ? ilsWhole : ilsFraction).format(value).replace(/‏/g, "");
}

const qtyFormat = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 3 });
export function formatQty(quantity: number): string {
  return qtyFormat.format(quantity);
}

export function formatVatRate(rate: number): string {
  return `${Math.round(rate * 1000) / 10}%`;
}

export function roundQty(quantity: number): number {
  return Math.round(quantity * 1000) / 1000;
}

export interface PricedLine {
  /** Price for one unit, in agorot, as the supplier quotes it. */
  unitPrice: number;
  quantity: number;
  priceIncludesVat: boolean;
}

/** The unit price including VAT (what the owner sees). */
export function grossPrice(price: number, priceIncludesVat: boolean, vatRate: number): number {
  return priceIncludesVat ? price : Math.round(price * (1 + vatRate));
}

/** The line total as the supplier quotes it (before or after VAT, like the unit price). */
export function lineTotal(line: PricedLine): number {
  return Math.round(line.unitPrice * line.quantity);
}

/** The line total before VAT. */
export function lineNet(line: PricedLine, vatRate: number): number {
  const gross = line.unitPrice * line.quantity;
  return Math.round(line.priceIncludesVat ? gross / (1 + vatRate) : gross);
}

export interface Totals {
  /** Sum of the items, before VAT. */
  itemsNet: number;
  /** Delivery fee, before VAT. */
  deliveryFee: number;
  /** itemsNet + deliveryFee */
  net: number;
  vat: number;
  /** net + vat */
  total: number;
}

export function computeTotals(lines: PricedLine[], vatRate: number, deliveryFee = 0): Totals {
  const itemsNet = lines.reduce((sum, line) => sum + lineNet(line, vatRate), 0);
  const fee = lines.length > 0 ? deliveryFee : 0;
  const net = itemsNet + fee;
  const vat = Math.round(net * vatRate);
  return { itemsNet, deliveryFee: fee, net, vat, total: net + vat };
}

export function sumTotals(list: Totals[]): Totals {
  return list.reduce<Totals>(
    (acc, t) => ({
      itemsNet: acc.itemsNet + t.itemsNet,
      deliveryFee: acc.deliveryFee + t.deliveryFee,
      net: acc.net + t.net,
      vat: acc.vat + t.vat,
      total: acc.total + t.total,
    }),
    { itemsNet: 0, deliveryFee: 0, net: 0, vat: 0, total: 0 },
  );
}
