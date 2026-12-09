import { formatDeliveryShort, formatILS, formatPhone, nextDeliveryDate, supplierCategoryMeta, WEEKDAYS } from "@fetch/shared";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BackIcon, ClockIcon, EditIcon, PaymentIcon, PhoneIcon, SearchIcon, TruckIcon, BasketIcon, CloseIcon } from "../components/icons.tsx";
import { ProductList, ProductRow } from "../components/ProductCard.tsx";
import { useIsTeam } from "../lib/queries-extra.ts";
import { ProductSheet } from "../components/ProductSheet.tsx";
import { EmptyState, Skeleton } from "../components/ui/Feedback.tsx";
import { Page, container } from "../components/ui/Page.tsx";
import { SupplierCover, SupplierLogo } from "../components/Visuals.tsx";
import { useCartSummary, useVatRate } from "../lib/cart.ts";
import { groupByCategory, normalizeText } from "../lib/catalog.ts";
import { cn } from "../lib/cn.ts";
import { useCatalog } from "../lib/queries.ts";

export function SupplierPage() {
  const { supplierId } = useParams();
  const navigate = useNavigate();
  const { data: catalog, isPending } = useCatalog();
  const cart = useCartSummary();
  const vatRate = useVatRate();
  const isTeam = useIsTeam();
  const [query, setQuery] = useState("");
  const [openProduct, setOpenProduct] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const tabsRef = useRef<HTMLDivElement>(null);

  const supplier = catalog?.suppliers.find((s) => s.id === supplierId);
  const products = useMemo(() => (catalog?.products ?? []).filter((p) => p.supplierId === supplierId && !p.hidden), [catalog, supplierId]);
  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return q ? products.filter((p) => normalizeText(`${p.name} ${p.description} ${p.sku}`).includes(q)) : products;
  }, [products, query]);
  const favorites = filtered.filter((p) => p.favorite);
  const groups = useMemo(() => {
    const byCategory = groupByCategory(filtered);
    return favorites.length > 0 && !query ? [{ category: "המועדפים שלך", products: favorites }, ...byCategory] : byCategory;
  }, [filtered, favorites, query]);

  // Highlight the tab of the section in view.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveCategory(visible.target.getAttribute("data-category"));
      },
      { rootMargin: "-140px 0px -60% 0px" },
    );
    sectionRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [groups]);

  // Keep the active tab visible in the tab bar.
  useEffect(() => {
    tabsRef.current?.querySelector(`[data-tab="${CSS.escape(activeCategory ?? "")}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [activeCategory]);

  if (isPending) return <SupplierSkeleton />;
  if (!supplier) {
    return <EmptyState emoji="🔍" title="הספק לא נמצא" text="ייתכן שהספק הוסר." action={<Link to="/" className="font-semibold text-brand-600">חזרה לדף הבית</Link>} />;
  }

  const meta = supplierCategoryMeta(supplier.category);
  const next = nextDeliveryDate(supplier.deliveryDays, supplier.orderCutoffTime);
  const group = cart.groups.find((g) => g.supplier.id === supplier.id);
  const progress = supplier.minOrder > 0 && group ? Math.min(1, group.itemsGross / supplier.minOrder) : 0;
  const selected = products.find((p) => p.id === openProduct);

  const jumpTo = (category: string) => {
    const el = sectionRefs.current.get(category);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 130, behavior: "smooth" });
  };

  return (
    <Page>
      {/* Hero */}
      <div className="md:mx-auto md:max-w-6xl md:px-6 md:pt-6">
        <div className="relative h-52 overflow-hidden md:h-80 md:rounded-[28px]">
          <motion.div className="size-full" initial={{ scale: 1.08 }} animate={{ scale: 1 }} transition={{ duration: 0.7, ease: "easeOut" }}>
            <SupplierCover supplier={supplier} photos={products.filter((p) => p.imageUrl).sort((a, b) => b.orderCount - a.orderCount).map((p) => p.imageUrl)} />
          </motion.div>
          <div className="absolute inset-x-0 top-0 flex justify-between p-4">
            <button type="button" onClick={() => navigate(-1)} aria-label="חזרה" className="grid size-11 place-items-center rounded-full bg-white/95 shadow-md backdrop-blur transition hover:bg-white active:scale-90">
              <BackIcon className="size-5" />
            </button>
            <Link to={`/manage/suppliers/${supplier.id}`} aria-label={isTeam ? "עריכת הספק" : "מחירון הספק"} className="grid size-11 place-items-center rounded-full bg-white/95 shadow-md backdrop-blur transition hover:bg-white active:scale-90">
              <EditIcon className="size-[18px]" />
            </Link>
          </div>
        </div>
      </div>

      <div className={container}>
        <div className="relative -mt-10 flex items-end gap-4 md:-mt-12">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15, type: "spring", stiffness: 260, damping: 18 }}>
            <SupplierLogo supplier={supplier} size={88} className="rounded-[22px] ring-4 ring-white md:size-[104px]" />
          </motion.div>
        </div>
        <h1 className="mt-3 text-[28px] font-extrabold leading-tight md:text-4xl">{supplier.name}</h1>
        <p className="mt-1 text-muted">
          {meta.emoji} {meta.label}
          {supplier.contactName && ` · ${supplier.contactName}`}
        </p>

        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          {supplier.minOrder > 0 && <InfoPill icon={<BasketIcon className="size-4" />}>מינימום {formatILS(supplier.minOrder)}</InfoPill>}
          {supplier.deliveryDays.length > 0 && (
            <InfoPill icon={<TruckIcon className="size-4" />}>
              ימי אספקה: {supplier.deliveryDays.map((d) => WEEKDAYS[d]!.short).join(" ")}
            </InfoPill>
          )}
          {supplier.orderCutoffTime && <InfoPill icon={<ClockIcon className="size-4" />}>הזמנה עד {supplier.orderCutoffTime}</InfoPill>}
          {next && <InfoPill highlight icon={<TruckIcon className="size-4" />}>אספקה הבאה: {formatDeliveryShort(next)}</InfoPill>}
          <InfoPill icon={<TruckIcon className="size-4" />}>{supplier.deliveryFee > 0 ? `משלוח ${formatILS(Math.round(supplier.deliveryFee * (1 + vatRate)))}` : "משלוח חינם"}</InfoPill>
          {supplier.paymentTerms && <InfoPill icon={<PaymentIcon className="size-4" />}>{supplier.paymentTerms}</InfoPill>}
          {supplier.whatsappPhone && <InfoPill icon={<PhoneIcon className="size-4" />}>{formatPhone(supplier.whatsappPhone)}</InfoPill>}
        </div>

        {group && supplier.minOrder > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-4 rounded-2xl bg-surface p-4">
            <p className="text-sm font-medium">
              {group.missingToMinimum > 0 ? (
                <>
                  חסרים עוד <b className="text-amber-700">{formatILS(group.missingToMinimum)}</b> למינימום ההזמנה
                </>
              ) : (
                <span className="text-brand-700">✓ הגעתם למינימום ההזמנה</span>
              )}
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
              <motion.div className={cn("h-full rounded-full", progress >= 1 ? "bg-brand-500" : "bg-amber-400")} animate={{ width: `${progress * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
            </div>
          </motion.div>
        )}
      </div>

      {/* Sticky category tabs + search */}
      <div className="sticky top-0 z-30 mt-6 border-b border-line bg-white/90 backdrop-blur-xl md:top-[72px]">
        <div className={cn(container, "flex items-center gap-3 py-2.5")}>
          <div ref={tabsRef} className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
            {groups.map((g) => (
              <button
                key={g.category}
                type="button"
                data-tab={g.category}
                onClick={() => jumpTo(g.category)}
                className={cn(
                  "relative h-10 shrink-0 rounded-full px-4 text-[15px] font-medium transition",
                  activeCategory === g.category ? "text-white" : "text-ink/75 hover:bg-surface",
                )}
              >
                {activeCategory === g.category && <motion.span layoutId="category-tab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <span className="relative">{g.category}</span>
              </button>
            ))}
          </div>
          <div className="relative w-36 shrink-0 md:w-64">
            <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`חיפוש ב${supplier.name}`}
              aria-label="חיפוש מוצרים אצל הספק"
              className="h-10 w-full rounded-full bg-surface ps-9 pe-8 text-sm outline-none focus:ring-2 focus:ring-brand-500/30"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="ניקוי החיפוש" className="absolute end-2 top-1/2 -translate-y-1/2 text-muted">
                <CloseIcon className="size-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={cn(container, "space-y-8 pt-6")}>
        {groups.map((g) => (
          <section
            key={g.category}
            data-category={g.category}
            ref={(el) => {
              if (el) sectionRefs.current.set(g.category, el);
              else sectionRefs.current.delete(g.category);
            }}
          >
            <h2 className="mb-3 text-xl font-bold">{g.category}</h2>
            <ProductList>
              {g.products.map((product) => (
                <ProductRow key={`${g.category}-${product.id}`} product={product} supplier={supplier} onOpen={() => setOpenProduct(product.id)} />
              ))}
            </ProductList>
          </section>
        ))}
        {groups.length === 0 && (
          <EmptyState
            emoji={query ? "🔍" : "📭"}
            title={query ? "לא מצאנו מוצרים" : "עוד אין מוצרים אצל הספק"}
            text={query ? "נסו מילה אחרת." : "העלו מחירון, או הוסיפו מוצרים בניהול המחירון."}
            action={!query && <Link to={`/manage/suppliers/${supplier.id}`} className="font-semibold text-brand-600">לניהול המחירון</Link>}
          />
        )}
      </div>

      <ProductSheet product={selected} supplier={supplier} onClose={() => setOpenProduct(null)} />
    </Page>
  );
}

function InfoPill({ icon, children, highlight }: { icon: ReactNode; children: ReactNode; highlight?: boolean }) {
  return (
    <span className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium", highlight ? "bg-brand-50 text-brand-800" : "bg-surface text-ink/80")}>
      {icon}
      {children}
    </span>
  );
}

function SupplierSkeleton() {
  return (
    <div>
      <Skeleton className="h-52 rounded-none md:mx-auto md:mt-6 md:h-80 md:max-w-6xl md:rounded-[28px]" />
      <div className={cn(container, "mt-6 space-y-4")}>
        <Skeleton className="h-9 w-1/2" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      </div>
    </div>
  );
}
