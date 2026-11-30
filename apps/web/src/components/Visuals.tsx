import { supplierCategoryMeta, type Product, type Supplier } from "@fetch/shared";
import { cn } from "../lib/cn.ts";
import { PackageIcon } from "./icons.tsx";

/**
 * Real photos only (partners: "not childish"). Without a photo we show a calm neutral tile,
 * or a soft shimmer while the web photo search runs.
 */
export function ProductImage({ product, className }: { product: Pick<Product, "imageUrl"> & { imageStatus?: Product["imageStatus"] }; category?: string; className?: string }) {
  if (product.imageUrl) {
    return <img src={product.imageUrl} alt="" loading="lazy" className={cn("size-full bg-white object-contain p-[6%]", className)} />;
  }
  const searching = product.imageStatus === "searching";
  return (
    <div className={cn("relative grid size-full place-items-center overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100", className)} aria-hidden="true">
      {searching && <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.6s_infinite] bg-gradient-to-r from-transparent via-white/70 to-transparent" />}
      <PackageIcon className="size-[34%] text-gray-300" strokeWidth={1.4} />
    </div>
  );
}

/** The supplier cover, or a collage of its product photos, or a soft color field. */
export function SupplierCover({ supplier, photos = [], className }: { supplier: Pick<Supplier, "id" | "category" | "coverUrl">; photos?: string[]; className?: string }) {
  if (supplier.coverUrl) {
    return <img src={supplier.coverUrl} alt="" loading="lazy" className={cn("size-full object-cover", className)} />;
  }
  const meta = supplierCategoryMeta(supplier.category);
  const shown = photos.slice(0, 3);
  return (
    <div
      className={cn("relative size-full overflow-hidden", className)}
      style={{ background: `linear-gradient(135deg, ${meta.colors[0]} 0%, #ffffff 55%, ${meta.colors[0]} 100%)` }}
      aria-hidden="true"
    >
      {shown.length > 0 ? (
        <div className="absolute inset-0 flex items-center justify-center gap-[4%] px-[6%]">
          {shown.map((src, i) => (
            <div
              key={src}
              className="aspect-square overflow-hidden rounded-2xl bg-white shadow-[0_8px_24px_-8px_rgba(0,0,0,0.25)]"
              style={{ width: shown.length === 1 ? "46%" : "30%", transform: `rotate(${(i - 1) * 4}deg) translateY(${i === 1 ? -4 : 6}%)` }}
            >
              <img src={src} alt="" loading="lazy" className="size-full object-contain p-[8%]" />
            </div>
          ))}
        </div>
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-white/80 px-4 py-1.5 text-sm font-semibold text-ink/60 backdrop-blur">{meta.label}</span>
        </div>
      )}
    </div>
  );
}

export function SupplierLogo({ supplier, size = 48, className }: { supplier: Pick<Supplier, "name" | "category" | "logoUrl">; size?: number; className?: string }) {
  const meta = supplierCategoryMeta(supplier.category);
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5", className)} style={{ width: size, height: size }}>
      {supplier.logoUrl ? (
        <img src={supplier.logoUrl} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center font-bold text-gray-700" style={{ background: meta.colors[0], fontSize: size * 0.42 }}>
          {supplier.name.trim().charAt(0)}
        </span>
      )}
    </div>
  );
}
