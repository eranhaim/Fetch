import { formatPhone, supplierCategoryMeta } from "@fetch/shared";
import { motion } from "motion/react";
import { Link } from "react-router";
import { ForwardIcon, PlusIcon, SpreadsheetIcon, WarningIcon } from "../../components/icons.tsx";
import { LinkButton } from "../../components/ui/Button.tsx";
import { EmptyState, Skeleton } from "../../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../../components/ui/Page.tsx";
import { SupplierLogo } from "../../components/Visuals.tsx";
import { cn } from "../../lib/cn.ts";
import { useCatalog } from "../../lib/queries.ts";

/** Add, edit and remove suppliers (spec section 7). */
export function SuppliersManagePage() {
  const { data: catalog, isPending } = useCatalog();
  const counts = new Map<string, number>();
  for (const p of catalog?.products ?? []) counts.set(p.supplierId, (counts.get(p.supplierId) ?? 0) + 1);

  return (
    <Page>
      <PageHeader
        title="הספקים שלי"
        subtitle="הוספה, עריכה ומחירים אישיים"
        actions={
          <>
            <LinkButton to="/manage/import" variant="outline" size="sm" className="hidden sm:inline-flex">
              <SpreadsheetIcon className="size-4" /> ייבוא מאקסל
            </LinkButton>
            <LinkButton to="/manage/suppliers/new" size="sm">
              <PlusIcon className="size-4" /> ספק חדש
            </LinkButton>
          </>
        }
      />
      <div className={cn(container, "pt-2")}>
        <Link to="/manage/import" className="mb-4 flex items-center gap-3 rounded-2xl bg-gradient-to-l from-brand-50 to-emerald-50 p-4 transition hover:shadow-card sm:hidden">
          <SpreadsheetIcon className="size-6 text-brand-600" />
          <span className="flex-1">
            <span className="block font-semibold">ייבוא ספקים ומוצרים מאקסל</span>
            <span className="block text-sm text-muted">מחירון או רשימה קיימת, בלי הקלדה</span>
          </span>
          <ForwardIcon className="size-5 text-muted" />
        </Link>

        {isPending && <Skeleton className="h-72 rounded-3xl" />}
        {catalog && catalog.suppliers.length === 0 && (
          <EmptyState emoji="🏪" title="עוד אין ספקים" text="הוסיפו את הספקים שאתם כבר עובדים איתם." action={<LinkButton to="/manage/suppliers/new">הוספת ספק</LinkButton>} />
        )}
        {catalog && catalog.suppliers.length > 0 && (
          <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line">
            {catalog.suppliers.map((s, i) => (
              <motion.div key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}>
                <Link to={`/manage/suppliers/${s.id}`} className="flex items-center gap-4 p-4 transition hover:bg-surface/70">
                  <SupplierLogo supplier={s} size={52} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[17px] font-semibold">{s.name}</div>
                    <div className="truncate text-sm text-muted">
                      {supplierCategoryMeta(s.category).emoji} {supplierCategoryMeta(s.category).label} · {counts.get(s.id) ?? 0} מוצרים
                    </div>
                  </div>
                  {s.whatsappPhone ? (
                    <span className="hidden text-sm text-muted tabular sm:block" dir="ltr">
                      {formatPhone(s.whatsappPhone)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                      <WarningIcon className="size-3.5" /> חסר וואטסאפ
                    </span>
                  )}
                  <ForwardIcon className="size-5 text-muted" />
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
