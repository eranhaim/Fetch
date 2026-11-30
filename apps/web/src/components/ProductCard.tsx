import { formatILS, formatQty, grossPrice, unitMeta, type Product, type Supplier } from "@fetch/shared";
import { useQuantity, useVatRate } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { HeartIcon } from "./icons.tsx";
import { QuantityControl, QuantityStepper } from "./Quantity.tsx";
import { ProductImage } from "./Visuals.tsx";

const PRICE_CHANGE_DAYS = 30;

export function priceChangedRecently(product: Product): boolean {
  if (product.previousPrice === null || !product.priceChangedAt) return false;
  return Date.now() - new Date(product.priceChangedAt).getTime() < PRICE_CHANGE_DAYS * 24 * 60 * 60 * 1000;
}

export function productSubtitle(product: Product): string {
  const unit = unitMeta(product.unit);
  if (product.packSize > 1) return `${formatQty(product.packSize)} יח׳ ב${unit.label}`;
  return product.description;
}

/** Price including VAT (what the owner sees everywhere). */
export function useGross(product: Pick<Product, "price" | "priceIncludesVat">): number {
  const vatRate = useVatRate();
  return grossPrice(product.price, product.priceIncludesVat, vatRate);
}

interface ProductCardProps {
  product: Product;
  supplier: Supplier;
  onOpen: () => void;
  showSupplier?: boolean;
  className?: string;
}

/** A photo card (home rows). */
export function ProductCard({ product, supplier, onOpen, showSupplier, className }: ProductCardProps) {
  const quantity = useQuantity(product.id);
  const unit = unitMeta(product.unit);
  const gross = useGross(product);
  const changed = priceChangedRecently(product);
  return (
    <div className={cn("group relative", className)}>
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <div className={cn("relative aspect-square overflow-hidden rounded-2xl bg-white transition-shadow", quantity > 0 ? "ring-[2.5px] ring-brand-500" : "ring-1 ring-black/[0.06]")}>
          <div className="size-full transition duration-300 ease-out group-hover:scale-[1.04]">
            <ProductImage product={product} />
          </div>
          {changed && <span className="absolute start-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950 shadow-sm">מחיר עודכן</span>}
          {product.favorite && !changed && (
            <span className="absolute start-2 top-2 grid size-7 place-items-center rounded-full bg-white/90 shadow-sm">
              <HeartIcon className="size-4 fill-rose-500 text-rose-500" />
            </span>
          )}
        </div>
        <div className="mt-2.5 space-y-0.5 px-0.5">
          <div className="text-[15px] font-semibold text-brand-700 tabular">
            {formatILS(gross)}
            <span className="ms-1 text-xs font-normal text-muted">/ {unit.short}</span>
          </div>
          <div className="line-clamp-2 text-[15px] font-medium leading-snug">{product.name}</div>
          <div className="truncate text-[13px] text-muted">{showSupplier ? supplier.name : productSubtitle(product) || " "}</div>
        </div>
      </button>
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
        <div className="pointer-events-auto absolute bottom-2 end-2">
          <QuantityControl product={product} />
        </div>
      </div>
    </div>
  );
}

/**
 * A dense row for ordering fast (partners: "no gaps between products"):
 * photo, name, price with VAT and the + / − control, one under the other.
 */
export function ProductRow({ product, supplier, onOpen, showSupplier }: ProductCardProps) {
  const quantity = useQuantity(product.id);
  const unit = unitMeta(product.unit);
  const gross = useGross(product);
  const changed = priceChangedRecently(product);
  return (
    <div className={cn("flex items-center gap-3 px-3 py-2.5 transition-colors", quantity > 0 ? "bg-brand-50/70" : "bg-white hover:bg-surface/60")}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <div className={cn("size-16 shrink-0 overflow-hidden rounded-xl bg-white ring-1", quantity > 0 ? "ring-brand-300" : "ring-black/[0.06]")}>
          <ProductImage product={product} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {product.favorite && <HeartIcon className="size-3.5 shrink-0 fill-rose-500 text-rose-500" />}
            <span className="truncate text-[15px] font-medium">{product.name}</span>
          </div>
          <div className="truncate text-[13px] text-muted">{showSupplier ? supplier.name : productSubtitle(product) || unit.label}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[15px] font-semibold text-brand-700 tabular">
            {formatILS(gross)}
            <span className="text-xs font-normal text-muted">/ {unit.short}</span>
            {changed && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">מחיר עודכן</span>}
          </div>
        </div>
      </button>
      {quantity > 0 ? <QuantityStepper product={product} className="bg-white shadow-sm" /> : <QuantityControl product={product} />}
    </div>
  );
}

/** A list of dense rows with thin dividers. Two columns on wide screens. */
export function ProductList({ children }: { children: React.ReactNode }) {
  // Each row draws its own bottom (and, in two columns, side) line; the -1px margin hides the last line.
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="-mb-px grid md:grid-cols-2 [&>*]:border-b [&>*]:border-line md:[&>*:nth-child(odd)]:border-e">{children}</div>
    </div>
  );
}
