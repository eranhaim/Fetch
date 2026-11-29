import { formatILS, formatQty, formatVatRate, unitMeta, type Totals } from "@fetch/shared";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import type { CartGroup, CartLine } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { WarningIcon } from "./icons.tsx";
import { QuantityStepper } from "./Quantity.tsx";
import { ProductImage } from "./Visuals.tsx";

export function CartLineRow({ line, category }: { line: CartLine; category: string }) {
  const unit = unitMeta(line.product.unit);
  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 py-3">
      <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-surface">
        <ProductImage product={line.product} category={category} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{line.product.name}</div>
        <div className="text-[13px] text-muted tabular">
          {formatILS(line.product.price)} ל{unit.label}
          {line.product.priceIncludesVat && " (כולל מע״מ)"}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-4">
        <QuantityStepper product={line.product} />
        <div className="w-20 text-end text-[15px] font-semibold tabular">{formatILS(line.lineTotal)}</div>
      </div>
    </motion.li>
  );
}

export function MinimumWarning({ group }: { group: CartGroup }) {
  if (group.missingToMinimum <= 0) return null;
  const progress = Math.min(1, group.totals.itemsNet / group.supplier.minOrder);
  return (
    <div className="rounded-2xl bg-amber-50 p-3.5 text-sm text-amber-900">
      <div className="flex items-center gap-2">
        <WarningIcon className="size-4 shrink-0" />
        <span>
          לא הגעתם למינימום ההזמנה ({formatILS(group.supplier.minOrder)}). חסרים <b>{formatILS(group.missingToMinimum)}</b>.
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-100">
        <div className="h-full rounded-full bg-amber-400" style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  );
}

function Row({ label, value, strong, className }: { label: ReactNode; value: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between", strong ? "text-lg font-bold" : "text-[15px] text-ink/75", className)}>
      <span>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}

export function TotalsBox({ totals, vatRate, itemCount, children }: { totals: Totals; vatRate: number; itemCount?: number; children?: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <Row label={itemCount !== undefined ? `מוצרים (${formatQty(itemCount)})` : "מוצרים"} value={formatILS(totals.itemsNet)} />
      {totals.deliveryFee > 0 && <Row label="דמי משלוח" value={formatILS(totals.deliveryFee)} />}
      <Row label="סה״כ לפני מע״מ" value={formatILS(totals.net)} />
      <Row label={`מע״מ (${formatVatRate(vatRate)})`} value={formatILS(totals.vat)} />
      <div className="border-t border-dashed border-line pt-2.5">
        <Row label="סה״כ כולל מע״מ" value={formatILS(totals.total)} strong />
      </div>
      {children}
    </div>
  );
}
