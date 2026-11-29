import { formatILS } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { CartLineRow, MinimumWarning, TotalsBox } from "../components/CartParts.tsx";
import { ForwardIcon, TrashIcon } from "../components/icons.tsx";
import { Button, LinkButton } from "../components/ui/Button.tsx";
import { EmptyState } from "../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { useCart, useCartSummary } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../lib/queries.ts";

/** One cart for all suppliers, split by supplier (spec section 9). */
export function CartPage() {
  const cart = useCartSummary();
  const clear = useCart((s) => s.clear);
  const { data: me } = useMe();
  const vatRate = me?.account.vatRate ?? 0.18;

  if (cart.itemCount === 0) {
    return (
      <Page>
        <PageHeader title="הסל שלי" back />
        <EmptyState emoji="🛒" title="הסל ריק" text="הוסיפו מוצרים מכל הספקים לאותו סל. בסוף ההזמנה כל ספק מקבל רק את שלו." action={<LinkButton to="/">לספקים שלי</LinkButton>} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="הסל שלי"
        subtitle={`${cart.itemCount} מוצרים מ-${cart.groups.length} ספקים`}
        back
        actions={
          <Button variant="ghost" size="sm" onClick={() => confirm("לרוקן את הסל?") && clear()} className="text-red-600">
            <TrashIcon className="size-4" /> ריקון
          </Button>
        }
      />
      <div className={cn(container, "grid grid-cols-1 gap-6 pt-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start")}>
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {cart.groups.map((group) => (
              <motion.section key={group.supplier.id} layout exit={{ opacity: 0, scale: 0.97 }} className="rounded-3xl border border-line p-4 md:p-5">
                <div className="flex items-center gap-3">
                  <SupplierLogo supplier={group.supplier} size={44} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-bold">{group.supplier.name}</h2>
                    <p className="text-sm text-muted tabular">
                      {group.lines.length} מוצרים · {formatILS(group.totals.itemsNet)} לפני מע״מ
                    </p>
                  </div>
                  <Link to={`/suppliers/${group.supplier.id}`} className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
                    הוספת מוצרים <ForwardIcon className="size-4" />
                  </Link>
                </div>
                <div className="mt-3">
                  <MinimumWarning group={group} />
                </div>
                <ul className="mt-1 divide-y divide-line">
                  <AnimatePresence initial={false}>
                    {group.lines.map((line) => (
                      <CartLineRow key={line.product.id} line={line} category={group.supplier.category} />
                    ))}
                  </AnimatePresence>
                </ul>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-sm">
                  <span className="text-muted">{group.totals.deliveryFee > 0 ? `כולל משלוח ${formatILS(group.totals.deliveryFee)}` : "משלוח חינם"}</span>
                  <span className="font-semibold tabular">סה״כ לספק: {formatILS(group.totals.total)} כולל מע״מ</span>
                </div>
              </motion.section>
            ))}
          </AnimatePresence>
        </div>

        <aside className="rounded-3xl bg-surface p-5 lg:sticky lg:top-24">
          <h2 className="mb-4 text-lg font-bold">סיכום</h2>
          <TotalsBox totals={cart.totals} vatRate={vatRate} itemCount={cart.itemCount} />
          {cart.groups.some((g) => g.missingToMinimum > 0) && (
            <p className="mt-3 text-sm text-amber-800">יש ספקים שלא הגעתם אצלם למינימום. אפשר להמשיך, אבל הספק עלול לא לספק.</p>
          )}
          <LinkButton to="/checkout" size="lg" className="mt-5 hidden w-full justify-between lg:flex">
            <span>להמשך ההזמנה</span>
            <span className="tabular">{formatILS(cart.totals.total)}</span>
          </LinkButton>
        </aside>
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-16 z-30 border-t border-line bg-white/95 p-3 backdrop-blur lg:hidden">
        <LinkButton to="/checkout" size="lg" className="w-full justify-between">
          <span>להמשך ההזמנה</span>
          <span className="tabular">{formatILS(cart.totals.total)}</span>
        </LinkButton>
      </div>
    </Page>
  );
}
