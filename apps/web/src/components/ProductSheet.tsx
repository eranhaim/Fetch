import { formatILS, formatQty, lineTotal, roundQty, unitMeta, type Product, type Supplier } from "@fetch/shared";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { cn } from "../lib/cn.ts";
import { productStep, useCart, useQuantity } from "../lib/cart.ts";
import { useToggleProduct } from "../lib/queries.ts";
import { HeartIcon, InfoIcon, MinusIcon, PlusIcon } from "./icons.tsx";
import { priceChangedRecently } from "./ProductCard.tsx";
import { Button } from "./ui/Button.tsx";
import { Sheet } from "./ui/Sheet.tsx";
import { ProductImage } from "./Visuals.tsx";

interface ProductSheetProps {
  product: Product | undefined;
  supplier: Supplier | undefined;
  onClose: () => void;
}

/** Product details with a quantity editor (Wolt item dialog). */
export function ProductSheet({ product, supplier, onClose }: ProductSheetProps) {
  // Keep the last product while the sheet animates out.
  const last = useRef<{ product: Product; supplier: Supplier } | null>(null);
  if (product && supplier) last.current = { product, supplier };
  const shown = last.current;

  return (
    <Sheet open={Boolean(product)} onClose={onClose} label={shown?.product.name ?? "מוצר"}>
      {shown && <ProductSheetBody key={shown.product.id} product={shown.product} supplier={shown.supplier} onClose={onClose} />}
    </Sheet>
  );
}

function ProductSheetBody({ product, supplier, onClose }: { product: Product; supplier: Supplier; onClose: () => void }) {
  const inCart = useQuantity(product.id);
  const setQuantity = useCart((s) => s.setQuantity);
  const toggle = useToggleProduct();
  const step = productStep(product);
  const unit = unitMeta(product.unit);
  const [quantity, setLocal] = useState(inCart || step);
  const [text, setText] = useState(String(inCart || step));

  useEffect(() => setText(String(quantity)), [quantity]);

  const change = (next: number) => setLocal(Math.max(0, roundQty(next)));
  const total = lineTotal({ unitPrice: product.price, quantity, priceIncludesVat: product.priceIncludesVat });

  const submit = () => {
    setQuantity(product.id, quantity);
    if (quantity === 0) toast(`${product.name} הוסר מהסל`);
    onClose();
  };

  const actionLabel = quantity === 0 ? (inCart > 0 ? "הסרה מהסל" : "בחרו כמות") : inCart > 0 ? "עדכון הסל" : "הוספה לסל";

  return (
    <div>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface md:aspect-[16/10]">
        <ProductImage product={product} category={supplier.category} />
      </div>

      <div className="space-y-4 p-5 md:p-6">
        <div>
          <Link to={`/suppliers/${supplier.id}`} onClick={onClose} className="text-sm font-medium text-brand-600 hover:underline">
            {supplier.name}
          </Link>
          <div className="mt-1 flex items-start gap-3">
            <h2 className="flex-1 text-2xl font-bold leading-tight">{product.name}</h2>
            <motion.button
              type="button"
              whileTap={{ scale: 0.8 }}
              onClick={() => toggle.mutate({ id: product.id, patch: { favorite: !product.favorite } })}
              aria-label={product.favorite ? "הסרה מהמועדפים" : "הוספה למועדפים"}
              aria-pressed={product.favorite}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-surface transition hover:bg-gray-200"
            >
              <HeartIcon className={cn("size-5 transition", product.favorite ? "fill-rose-500 text-rose-500" : "text-ink")} />
            </motion.button>
          </div>
          <p className="mt-2 text-xl font-semibold text-brand-700 tabular">
            {formatILS(product.price)}
            <span className="ms-1.5 text-sm font-normal text-muted">
              ל{unit.label} · {product.priceIncludesVat ? "כולל מע״מ" : "לפני מע״מ"}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-[13px]">
          {product.packSize > 1 && <span className="rounded-full bg-surface px-3 py-1.5">{formatQty(product.packSize)} יח׳ ב{unit.label}</span>}
          {product.category && <span className="rounded-full bg-surface px-3 py-1.5">{product.category}</span>}
          {product.sku && <span className="rounded-full bg-surface px-3 py-1.5">מק״ט {product.sku}</span>}
          {step !== 1 && <span className="rounded-full bg-surface px-3 py-1.5">מוסיפים {formatQty(step)} בכל פעם</span>}
        </div>

        {product.description && <p className="leading-relaxed text-ink/80">{product.description}</p>}

        {priceChangedRecently(product) && product.previousPrice !== null && (
          <div className="flex gap-2.5 rounded-2xl bg-amber-50 p-3.5 text-sm text-amber-900">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              המחיר עודכן: היה {formatILS(product.previousPrice)}, עכשיו {formatILS(product.price)}.
            </span>
          </div>
        )}
        {product.notes && <p className="rounded-2xl bg-surface p-3.5 text-sm text-ink/80">{product.notes}</p>}
      </div>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-line bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="flex h-13 items-center rounded-2xl bg-surface">
          <button type="button" onClick={() => change(quantity - step)} disabled={quantity <= 0} aria-label="הפחתה" className="grid size-13 place-items-center rounded-2xl transition hover:bg-gray-200 active:scale-90 disabled:opacity-30">
            <MinusIcon className="size-5" />
          </button>
          <input
            inputMode="decimal"
            aria-label="כמות"
            value={text}
            onChange={(e) => {
              const value = e.target.value.replace(",", ".");
              if (!/^\d*\.?\d{0,3}$/.test(value)) return;
              setText(value);
              const parsed = Number(value);
              if (value !== "" && Number.isFinite(parsed)) setLocal(roundQty(parsed));
            }}
            onBlur={() => setText(String(quantity))}
            className="w-14 bg-transparent text-center text-lg font-bold tabular outline-none"
          />
          <button type="button" onClick={() => change(quantity + step)} aria-label="הוספה" className="grid size-13 place-items-center rounded-2xl text-brand-600 transition hover:bg-gray-200 active:scale-90">
            <PlusIcon className="size-5" strokeWidth={2.6} />
          </button>
        </div>
        <Button
          size="lg"
          variant={quantity === 0 && inCart > 0 ? "danger" : "primary"}
          disabled={quantity === 0 && inCart === 0}
          onClick={submit}
          className="flex-1 justify-between"
        >
          <span>{actionLabel}</span>
          {quantity > 0 && <span className="tabular">{formatILS(total)}</span>}
        </Button>
      </div>
    </div>
  );
}
