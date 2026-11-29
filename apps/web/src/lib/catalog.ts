import { supplierCategoryMeta, type Product, type Supplier } from "@fetch/shared";

/** Lower case, no niqqud, no quote marks: "מק״ט" and "מקט" match. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[֑-ׇ]/g, "")
    .replace(/[״"׳'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every word of the query must appear in the product name, description, SKU, category or supplier name. */
export function searchProducts(products: Product[], suppliers: Map<string, Supplier>, query: string): Product[] {
  const words = normalizeText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  return products
    .filter((p) => !p.hidden)
    .map((p) => {
      const name = normalizeText(p.name);
      const haystack = [name, normalizeText(p.description), normalizeText(p.sku), normalizeText(p.category), normalizeText(suppliers.get(p.supplierId)?.name ?? "")].join(" ");
      if (!words.every((w) => haystack.includes(w))) return null;
      const score = (name.startsWith(words[0]!) ? 4 : 0) + (words.every((w) => name.includes(w)) ? 2 : 0) + Math.min(p.orderCount, 10) / 10;
      return { p, score };
    })
    .filter((x): x is { p: Product; score: number } => x !== null)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, "he"))
    .map((x) => x.p);
}

export function searchSuppliers(suppliers: Supplier[], query: string): Supplier[] {
  const q = normalizeText(query);
  if (!q) return [];
  return suppliers.filter((s) => normalizeText(`${s.name} ${supplierCategoryMeta(s.category).label}`).includes(q));
}

export const GENERAL_CATEGORY = "כללי";

/** Products grouped by their category, in the order of first appearance. */
export function groupByCategory(products: Product[]): { category: string; products: Product[] }[] {
  const groups = new Map<string, Product[]>();
  for (const product of products) {
    const key = product.category.trim() || GENERAL_CATEGORY;
    const list = groups.get(key) ?? [];
    list.push(product);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([category, list]) => ({ category, products: list }));
}

export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return "לילה טוב";
  if (hour < 12) return "בוקר טוב";
  if (hour < 17) return "צהריים טובים";
  if (hour < 21) return "ערב טוב";
  return "לילה טוב";
}
