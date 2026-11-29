import { formatQty, type Product } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import type { MouseEvent } from "react";
import { cn } from "../lib/cn.ts";
import { productStep, useCart, useQuantity } from "../lib/cart.ts";
import { MinusIcon, PlusIcon, TrashIcon } from "./icons.tsx";

type StepProduct = Pick<Product, "id" | "step" | "unit">;

function useStepper(product: StepProduct) {
  const quantity = useQuantity(product.id);
  const setQuantity = useCart((s) => s.setQuantity);
  const step = productStep(product);
  const add = (event?: MouseEvent) => {
    event?.stopPropagation();
    navigator.vibrate?.(8);
    setQuantity(product.id, quantity + step);
  };
  const remove = (event?: MouseEvent) => {
    event?.stopPropagation();
    const next = quantity - step;
    setQuantity(product.id, next < step / 2 ? 0 : next);
  };
  return { quantity, step, add, remove, isLast: quantity - step < step / 2 };
}

/** Wolt-style control over a product image: a "+" that grows into "− 2 +". */
export function QuantityControl({ product }: { product: StepProduct }) {
  const { quantity, add, remove, isLast } = useStepper(product);
  const active = quantity > 0;
  return (
    <motion.div
      layout
      transition={{ type: "spring", stiffness: 520, damping: 34 }}
      className={cn("flex items-center rounded-full shadow-pop", active ? "bg-brand-500 text-white" : "bg-white text-brand-600")}
      style={{ borderRadius: 999 }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {active && (
          <motion.button
            key="minus"
            type="button"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            onClick={remove}
            aria-label={isLast ? "הסרה מהסל" : "הפחתה"}
            className="grid size-10 place-items-center rounded-full transition active:scale-90"
          >
            {isLast ? <TrashIcon className="size-[18px]" /> : <MinusIcon className="size-5" />}
          </motion.button>
        )}
        {active && (
          <motion.span
            key={`q-${quantity}`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="min-w-7 text-center text-[15px] font-bold tabular"
          >
            {formatQty(quantity)}
          </motion.span>
        )}
      </AnimatePresence>
      <motion.button
        layout="position"
        type="button"
        onClick={add}
        aria-label="הוספה לסל"
        whileTap={{ scale: 0.85 }}
        className="grid size-10 place-items-center rounded-full"
      >
        <PlusIcon className="size-5" strokeWidth={2.6} />
      </motion.button>
    </motion.div>
  );
}

/** An inline stepper for lists (cart, checkout). Always shows "− qty +". */
export function QuantityStepper({ product, className }: { product: StepProduct; className?: string }) {
  const { quantity, add, remove, isLast } = useStepper(product);
  return (
    <div className={cn("flex h-10 items-center rounded-full bg-surface", className)}>
      <button type="button" onClick={remove} aria-label={isLast ? "הסרה מהסל" : "הפחתה"} className="grid size-10 place-items-center rounded-full text-ink/80 transition hover:bg-gray-200 active:scale-90">
        {isLast ? <TrashIcon className="size-4 text-red-500" /> : <MinusIcon className="size-4" />}
      </button>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={quantity} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="min-w-8 text-center text-[15px] font-semibold tabular">
          {formatQty(quantity)}
        </motion.span>
      </AnimatePresence>
      <button type="button" onClick={add} aria-label="הוספה" className="grid size-10 place-items-center rounded-full text-brand-600 transition hover:bg-gray-200 active:scale-90">
        <PlusIcon className="size-4" strokeWidth={2.6} />
      </button>
    </div>
  );
}
