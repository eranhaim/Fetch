import { formatILS, formatQty, unitMeta, type Product, type Supplier } from "@fetch/shared";
import { cn } from "../lib/cn.ts";
import { useQuantity } from "../lib/cart.ts";
import { HeartIcon } from "./icons.tsx";
import { QuantityControl } from "./Quantity.tsx";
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

interface ProductCardProps {
  product: Product;
  supplier: Supplier;
  onOpen: () => void;
  /** Show the supplier name (in search and home rows). */
  showSupplier?: boolean;
  className?: string;
}

export function ProductCard({ product, supplier, onOpen, showSupplier, className }: ProductCardProps) {
  const quantity = useQuantity(product.id);
  const unit = unitMeta(product.unit);
  const changed = priceChangedRecently(product);
  return (
    <div className={cn("group relative", className)}>
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <div
          className={cn(
            "relative aspect-square overflow-hidden rounded-2xl bg-surface transition-shadow duration-200",
            quantity > 0 ? "ring-[2.5px] ring-brand-500" : "ring-1 ring-black/[0.03]",
          )}
        >
          <div className="size-full transition duration-300 ease-out group-hover:scale-[1.05]">
            <ProductImage product={product} category={supplier.category} />
          </div>
          {changed && (
            <span className="absolute start-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950 shadow-sm">מחיר עודכן</span>
          )}
          {product.favorite && !changed && (
            <span className="absolute start-2 top-2 grid size-7 place-items-center rounded-full bg-white/90 shadow-sm">
              <HeartIcon className="size-4 fill-rose-500 text-rose-500" />
            </span>
          )}
        </div>
        <div className="mt-2.5 space-y-0.5 px-0.5">
          <div className="text-[15px] font-semibold text-brand-700 tabular">
            {formatILS(product.price)}
            <span className="ms-1 text-xs font-normal text-muted">/ {unit.short}</span>
          </div>
          <div className="line-clamp-2 text-[15px] font-medium leading-snug">{product.name}</div>
          <div className="truncate text-[13px] text-muted">{showSupplier ? supplier.name : productSubtitle(product) || " "}</div>
        </div>
      </button>
      {/* Over the image, outside the button (no button inside a button). */}
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
        <div className="pointer-events-auto absolute bottom-2 end-2">
          <QuantityControl product={product} />
        </div>
      </div>
    </div>
  );
}
