import { supplierCategoryMeta, type Product, type Supplier } from "@fetch/shared";
import { cn } from "../lib/cn.ts";

function hash(value: string): number {
  let h = 0;
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Positions (percent) for the small decorative emojis on a generated cover. */
const SPRINKLES = [
  { top: 12, start: 10, rotate: -18, scale: 0.9 },
  { top: 62, start: 22, rotate: 14, scale: 0.7 },
  { top: 20, start: 40, rotate: 8, scale: 0.55 },
  { top: 70, start: 50, rotate: -10, scale: 0.6 },
];

/** The supplier cover image, or a generated cover (category colors + emoji) when there is none. */
export function SupplierCover({ supplier, className }: { supplier: Pick<Supplier, "id" | "category" | "coverUrl">; className?: string }) {
  if (supplier.coverUrl) {
    return <img src={supplier.coverUrl} alt="" loading="lazy" className={cn("size-full object-cover", className)} />;
  }
  const meta = supplierCategoryMeta(supplier.category);
  const h = hash(supplier.id);
  const angle = 115 + (h % 50);
  const sprinkles = SPRINKLES.filter((_, i) => (h >> i) % 3 !== 0);
  return (
    <div
      className={cn("relative size-full select-none overflow-hidden", className)}
      style={{ background: `linear-gradient(${angle}deg, ${meta.colors[0]} 0%, ${meta.colors[1]} 100%)`, containerType: "size" }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 opacity-[0.08]"
        style={{ backgroundImage: "radial-gradient(#000 1.2px, transparent 1.2px)", backgroundSize: "16px 16px" }}
      />
      {sprinkles.map((s, i) => (
        <span
          key={i}
          className="absolute opacity-35"
          style={{ top: `${s.top}%`, insetInlineStart: `${s.start}%`, fontSize: `${18 * s.scale}cqh`, transform: `rotate(${s.rotate}deg)` }}
        >
          {meta.emoji}
        </span>
      ))}
      <span
        className="absolute top-1/2 drop-shadow-[0_12px_20px_rgba(0,0,0,0.2)]"
        style={{ insetInlineEnd: "9%", fontSize: "58cqh", lineHeight: 1, transform: "translateY(-50%) rotate(-10deg)" }}
      >
        {meta.emoji}
      </span>
    </div>
  );
}

export function SupplierLogo({ supplier, size = 48, className }: { supplier: Pick<Supplier, "name" | "category" | "logoUrl">; size?: number; className?: string }) {
  const meta = supplierCategoryMeta(supplier.category);
  return (
    <div
      className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5", className)}
      style={{ width: size, height: size }}
    >
      {supplier.logoUrl ? (
        <img src={supplier.logoUrl} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center font-bold text-gray-700" style={{ background: meta.colors[0], fontSize: size * 0.42 }}>
          {supplier.name.trim().charAt(0) || meta.emoji}
        </span>
      )}
    </div>
  );
}

/** The product image, or a soft tile with the product emoji. */
export function ProductImage({
  product,
  category,
  className,
}: {
  product: Pick<Product, "imageUrl" | "emoji">;
  /** The supplier category, for the tile color and the default emoji. */
  category: string;
  className?: string;
}) {
  if (product.imageUrl) {
    return <img src={product.imageUrl} alt="" loading="lazy" className={cn("size-full object-cover", className)} />;
  }
  const meta = supplierCategoryMeta(category);
  return (
    <div
      className={cn("grid size-full select-none place-items-center", className)}
      style={{ background: `radial-gradient(circle at 50% 38%, #ffffff 0%, ${meta.colors[0]} 78%)`, containerType: "size" }}
      aria-hidden="true"
    >
      <span className="drop-shadow-[0_8px_12px_rgba(0,0,0,0.14)]" style={{ fontSize: "46cqh", lineHeight: 1 }}>
        {product.emoji || meta.emoji}
      </span>
    </div>
  );
}
