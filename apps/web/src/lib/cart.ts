import {
  computeTotals,
  grossPrice,
  roundQty,
  sumTotals,
  unitMeta,
  type CatalogResponse,
  type Product,
  type Supplier,
  type Totals,
} from "@fetch/shared";
import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useCatalog, useMe } from "./queries.ts";

/** The cart keeps only product IDs and quantities; prices always come from the catalog. */
interface CartState {
  items: Record<string, number>;
  setQuantity: (productId: string, quantity: number) => void;
  replace: (items: Record<string, number>) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: {},
      setQuantity: (productId, quantity) =>
        set((state) => {
          const items = { ...state.items };
          if (quantity <= 0) delete items[productId];
          else items[productId] = roundQty(quantity);
          return { items };
        }),
      replace: (items) => set({ items }),
      clear: () => set({ items: {} }),
    }),
    { name: "fetch-cart-v1" },
  ),
);

export function useQuantity(productId: string): number {
  return useCart((state) => state.items[productId] ?? 0);
}

/** The amount that one "+" adds. */
export function productStep(product: Pick<Product, "step" | "unit">): number {
  if (product.step > 0) return product.step;
  return unitMeta(product.unit).decimal ? 0.5 : 1;
}

export interface CartLine {
  product: Product;
  quantity: number;
  lineTotal: number;
}

export interface CartGroup {
  supplier: Supplier;
  lines: CartLine[];
  totals: Totals;
  /** The items total including VAT (what the owner sees; the minimum order is compared with it). */
  itemsGross: number;
  /** How much is missing (agorot, including VAT) to reach the supplier's minimum order. */
  missingToMinimum: number;
}

export interface CartSummary {
  groups: CartGroup[];
  totals: Totals;
  itemCount: number;
  unitCount: number;
}

export function buildCart(items: Record<string, number>, catalog: CatalogResponse | undefined, vatRate: number): CartSummary {
  if (!catalog) return { groups: [], totals: sumTotals([]), itemCount: 0, unitCount: 0 };
  const productById = new Map(catalog.products.map((p) => [p.id, p]));
  const linesBySupplier = new Map<string, CartLine[]>();
  for (const [productId, quantity] of Object.entries(items)) {
    const product = productById.get(productId);
    if (!product || quantity <= 0) continue;
    // The owner sees prices including VAT (partners' request).
    const line = { product, quantity, lineTotal: Math.round(grossPrice(product.price, product.priceIncludesVat, vatRate) * quantity) };
    const list = linesBySupplier.get(product.supplierId) ?? [];
    list.push(line);
    linesBySupplier.set(product.supplierId, list);
  }
  const groups: CartGroup[] = [];
  for (const supplier of catalog.suppliers) {
    const lines = linesBySupplier.get(supplier.id);
    if (!lines?.length) continue;
    lines.sort((a, b) => a.product.name.localeCompare(b.product.name, "he"));
    const totals = computeTotals(
      lines.map((l) => ({ unitPrice: l.product.price, quantity: l.quantity, priceIncludesVat: l.product.priceIncludesVat })),
      vatRate,
      supplier.deliveryFee,
    );
    const itemsGross = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    groups.push({ supplier, lines, totals, itemsGross, missingToMinimum: Math.max(0, supplier.minOrder - itemsGross) });
  }
  return {
    groups,
    totals: sumTotals(groups.map((g) => g.totals)),
    itemCount: groups.reduce((n, g) => n + g.lines.length, 0),
    unitCount: groups.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.quantity, 0), 0),
  };
}

export function useVatRate(): number {
  return useMe().data?.account.vatRate ?? 0.18;
}

export function useCartSummary(): CartSummary {
  const items = useCart((state) => state.items);
  const { data: catalog } = useCatalog();
  const { data: me } = useMe();
  const vatRate = me?.account.vatRate ?? 0.18;
  return useMemo(() => buildCart(items, catalog, vatRate), [items, catalog, vatRate]);
}
