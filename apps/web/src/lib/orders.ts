import { ownerStatus, roundQty, type CatalogResponse, type Order, type OwnerStatus } from "@fetch/shared";

/** Adds the quantities of `extra` to the cart items. */
export function mergeItems(current: Record<string, number>, extra: Record<string, number>): Record<string, number> {
  const merged = { ...current };
  for (const [id, quantity] of Object.entries(extra)) merged[id] = roundQty((merged[id] ?? 0) + quantity);
  return merged;
}

/** One status for the whole order (what the business sees), from the statuses of its supplier parts. */
export function orderStatusSummary(order: Pick<Order, "supplierOrders">): OwnerStatus {
  const statuses = order.supplierOrders.map((s) => ownerStatus(s.status));
  if (statuses.includes("failed")) return "failed";
  const open = statuses.filter((s) => s !== "cancelled");
  if (open.length === 0) return "cancelled";
  if (open.every((s) => s === "supplied")) return "supplied";
  if (open.every((s) => s === "confirmed" || s === "supplied")) return "confirmed";
  return "pending";
}

/**
 * Puts the products of an old order in a new cart, with today's prices.
 * Reports how many prices changed and how many products are gone (spec section 14).
 */
export function reorderToCart(order: Order, catalog: CatalogResponse | undefined) {
  const products = new Map((catalog?.products ?? []).map((p) => [p.id, p]));
  const suppliers = new Set((catalog?.suppliers ?? []).map((s) => s.id));
  const items: Record<string, number> = {};
  let missing = 0;
  let priceChanges = 0;
  for (const so of order.supplierOrders) {
    for (const item of so.items) {
      const product = products.get(item.productId);
      if (!product || !suppliers.has(product.supplierId)) {
        missing += 1;
        continue;
      }
      if (product.price !== item.unitPrice) priceChanges += 1;
      items[product.id] = roundQty((items[product.id] ?? 0) + item.quantity);
    }
  }
  return { items, added: Object.keys(items).length, missing, priceChanges };
}
