import { supplierCategoryMeta } from "@fetch/shared";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CloseIcon, SearchIcon } from "../components/icons.tsx";
import { ProductCard } from "../components/ProductCard.tsx";
import { ProductSheet } from "../components/ProductSheet.tsx";
import { EmptyState } from "../components/ui/Feedback.tsx";
import { Page, container } from "../components/ui/Page.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { searchProducts, searchSuppliers } from "../lib/catalog.ts";
import { cn } from "../lib/cn.ts";
import { useDebounced } from "../lib/hooks.ts";
import { useCatalog } from "../lib/queries.ts";

const SUGGESTIONS = ["חלב", "קרואסון", "כוסות", "קפה", "עגבניות", "ניקוי"];

/** Search across all suppliers at once (spec section 8). */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const debounced = useDebounced(query, 120);
  const { data: catalog } = useCatalog();
  const [openProduct, setOpenProduct] = useState<string | null>(null);

  const supplierById = useMemo(() => new Map((catalog?.suppliers ?? []).map((s) => [s.id, s])), [catalog]);
  const products = useMemo(
    () => searchProducts((catalog?.products ?? []).filter((p) => supplierById.has(p.supplierId)), supplierById, debounced),
    [catalog, supplierById, debounced],
  );
  const suppliers = useMemo(() => searchSuppliers(catalog?.suppliers ?? [], debounced), [catalog, debounced]);
  const selected = catalog?.products.find((p) => p.id === openProduct);

  const update = (value: string) => {
    setQuery(value);
    setParams(value ? { q: value } : {}, { replace: true });
  };

  return (
    <Page>
      <div className="sticky top-0 z-30 border-b border-line/60 bg-white/90 backdrop-blur-xl md:top-[72px]">
        <div className={cn(container, "py-3 md:py-5")}>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => update(e.target.value)}
              placeholder="מה צריך להזמין? מוצר, מק״ט או ספק"
              aria-label="חיפוש"
              className="h-13 w-full rounded-2xl bg-surface ps-12 pe-12 text-[16px] outline-none transition focus:bg-white focus:ring-2 focus:ring-brand-500/30"
            />
            {query && (
              <button type="button" onClick={() => update("")} aria-label="ניקוי" className="absolute end-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-gray-200 text-ink/70">
                <CloseIcon className="size-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={cn(container, "pt-6")}>
        {!debounced.trim() ? (
          <div>
            <p className="mb-3 text-sm font-medium text-muted">חיפושים נפוצים</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => update(s)} className="h-10 rounded-full bg-surface px-4 text-[15px] transition hover:bg-gray-200 active:scale-95">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : products.length === 0 && suppliers.length === 0 ? (
          <EmptyState emoji="🤷" title={`לא מצאנו את "${debounced}"`} text="נסו מילה אחרת, או הוסיפו את המוצר לקטלוג של הספק." />
        ) : (
          <div className="space-y-8">
            {suppliers.length > 0 && (
              <section>
                <h2 className="mb-3 text-lg font-bold">ספקים</h2>
                <div className="flex flex-wrap gap-2">
                  {suppliers.map((s) => (
                    <Link key={s.id} to={`/suppliers/${s.id}`} className="flex items-center gap-2.5 rounded-2xl border border-line py-2 ps-2 pe-4 transition hover:bg-surface">
                      <SupplierLogo supplier={s} size={36} className="rounded-xl" />
                      <span>
                        <span className="block text-[15px] font-semibold">{s.name}</span>
                        <span className="block text-xs text-muted">{supplierCategoryMeta(s.category).label}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {products.length > 0 && (
              <section>
                <h2 className="mb-4 text-lg font-bold">
                  מוצרים <span className="font-normal text-muted">({products.length})</span>
                </h2>
                <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                  {products.slice(0, 60).map((product) => {
                    const supplier = supplierById.get(product.supplierId)!;
                    return <ProductCard key={product.id} product={product} supplier={supplier} onOpen={() => setOpenProduct(product.id)} showSupplier />;
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <ProductSheet product={selected} supplier={selected ? supplierById.get(selected.supplierId) : undefined} onClose={() => setOpenProduct(null)} />
    </Page>
  );
}
