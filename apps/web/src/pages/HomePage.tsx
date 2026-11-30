import { formatDate, formatILS, supplierCategoryMeta, type Order, type Product, type Supplier } from "@fetch/shared";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { MapPinIcon, PlusIcon, ReorderIcon, SearchIcon, SpreadsheetIcon, StoreIcon, TrendDownIcon, TrendUpIcon, WalletIcon } from "../components/icons.tsx";
import { ProductCard } from "../components/ProductCard.tsx";
import { ProductSheet } from "../components/ProductSheet.tsx";
import { Scroller } from "../components/Scroller.tsx";
import { SupplierCard } from "../components/SupplierCard.tsx";
import { LinkButton } from "../components/ui/Button.tsx";
import { Skeleton } from "../components/ui/Feedback.tsx";
import { Page, SectionTitle, container } from "../components/ui/Page.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { useCart, useCartSummary } from "../lib/cart.ts";
import { useIsTeam } from "../lib/queries-extra.ts";
import { greeting } from "../lib/catalog.ts";
import { cn } from "../lib/cn.ts";
import { useCatalog, useMe, useOrders, useStats } from "../lib/queries.ts";
import { mergeItems, orderStatusSummary, reorderToCart } from "../lib/orders.ts";
import { StatusBadge } from "../components/ui/Feedback.tsx";

export function HomePage() {
  const { data: me } = useMe();
  const { data: catalog, isPending } = useCatalog();
  const [category, setCategory] = useState<string | null>(null);
  const [openProduct, setOpenProduct] = useState<string | null>(null);
  const cart = useCartSummary();

  const suppliers = catalog?.suppliers ?? [];
  const supplierById = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const categories = useMemo(() => [...new Set(suppliers.map((s) => s.category))].map(supplierCategoryMeta), [suppliers]);
  const visibleSuppliers = category ? suppliers.filter((s) => s.category === category) : suppliers;
  const cartCountBySupplier = new Map(cart.groups.map((g) => [g.supplier.id, g.lines.length]));

  const visibleProducts = (catalog?.products ?? []).filter((p) => !p.hidden && supplierById.has(p.supplierId));
  const frequent = [...visibleProducts].filter((p) => p.orderCount > 0).sort((a, b) => b.orderCount - a.orderCount).slice(0, 14);
  const favorites = visibleProducts.filter((p) => p.favorite);
  const selected = catalog?.products.find((p) => p.id === openProduct);
  const isTeam = useIsTeam();
  // Real photos for the supplier covers and the category circles (no emojis).
  const photosBySupplier = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of [...(catalog?.products ?? [])].sort((a, b) => b.orderCount - a.orderCount)) {
      if (!p.imageUrl || p.hidden) continue;
      const list = map.get(p.supplierId) ?? [];
      if (list.length < 3) list.push(p.imageUrl);
      map.set(p.supplierId, list);
    }
    return map;
  }, [catalog]);
  const photoForCategory = (id: string) => suppliers.filter((s) => s.category === id).map((s) => photosBySupplier.get(s.id)?.[0]).find(Boolean);

  if (!me) return null;

  return (
    <Page>
      {/* Mobile header */}
      <div className={cn(container, "pt-5 md:hidden")}>
        <p className="flex items-center gap-1.5 text-[13px] text-muted">
          <MapPinIcon className="size-3.5 text-brand-600" />
          אספקה אל <span className="font-medium text-ink">{me.account.deliveryAddress}</span>
        </p>
        <h1 className="mt-1 text-[26px] font-extrabold leading-tight">
          {greeting()}, {me.user.name.split(" ")[0]} 👋
        </h1>
        <Link to="/search" className="mt-4 flex h-12 items-center gap-3 rounded-full bg-surface px-4 text-muted transition active:scale-[0.99]">
          <SearchIcon className="size-5" />
          חיפוש מוצרים וספקים
        </Link>
      </div>

      <div className={cn(container, "hidden pt-9 md:block")}>
        <h1 className="text-[34px] font-extrabold leading-tight">
          {greeting()}, {me.user.name.split(" ")[0]} 👋
        </h1>
        <p className="mt-1 text-lg text-muted">מה מזמינים היום ל{me.account.businessName}?</p>
      </div>

      {isPending ? (
        <HomeSkeleton />
      ) : suppliers.length === 0 ? (
        <Onboarding />
      ) : (
        <div className="space-y-11 pt-6 md:pt-8">
          {categories.length > 1 && (
            <div className={container}>
              <Scroller className="gap-2 pb-1 md:gap-3">
                <CategoryCircle label="הכל" active={category === null} onClick={() => setCategory(null)} />
                {categories.map((c) => (
                  <CategoryCircle key={c.id} photo={photoForCategory(c.id)} label={c.label} color={c.colors[0]} active={category === c.id} onClick={() => setCategory(category === c.id ? null : c.id)} />
                ))}
              </Scroller>
            </div>
          )}

          <section className={container}>
            <SectionTitle
              title="הספקים שלך"
              action={
                <Link to="/manage" className="text-[15px] font-semibold text-brand-600 hover:underline">
                  ניהול ספקים
                </Link>
              }
            />
            <div className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSuppliers.map((supplier, i) => (
                <SupplierCard key={supplier.id} supplier={supplier} index={i} cartCount={cartCountBySupplier.get(supplier.id)} photos={photosBySupplier.get(supplier.id)} />
              ))}
              {!category && isTeam && <AddSupplierCard />}
            </div>
          </section>

          {frequent.length > 0 && (
            <ProductRow title="מוזמנים הכי הרבה" products={frequent} suppliers={supplierById} onOpen={setOpenProduct} />
          )}
          {favorites.length > 0 && (
            <ProductRow title="המועדפים שלך ❤️" products={favorites} suppliers={supplierById} onOpen={setOpenProduct} />
          )}

          <div className={cn(container, "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]")}>
            <RecentOrders />
            <MonthlySpend />
          </div>
        </div>
      )}

      <ProductSheet product={selected} supplier={selected ? supplierById.get(selected.supplierId) : undefined} onClose={() => setOpenProduct(null)} />
    </Page>
  );
}

function CategoryCircle({ photo, label, color = "#F2F2F4", active, onClick }: { photo?: string; label: string; color?: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="flex w-[76px] shrink-0 snap-start flex-col items-center gap-2 md:w-[88px]">
      <motion.span
        whileTap={{ scale: 0.9 }}
        whileHover={{ y: -3 }}
        className={cn("grid size-16 place-items-center overflow-hidden rounded-full bg-white ring-1 ring-black/5 transition md:size-[72px]", active && "ring-[3px] ring-brand-500 ring-offset-2")}
        style={{ background: color }}
      >
        {photo ? <img src={photo} alt="" className="size-full object-contain p-2" /> : <StoreIcon className="size-7 text-ink/45" />}
      </motion.span>
      <span className={cn("line-clamp-2 text-center text-[13px] leading-tight", active ? "font-semibold text-brand-700" : "text-ink/80")}>{label}</span>
    </button>
  );
}

function AddSupplierCard() {
  return (
    <Link
      to="/manage/suppliers/new"
      className="group flex aspect-[16/9] flex-col items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-line text-muted transition hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-700"
    >
      <span className="grid size-12 place-items-center rounded-full bg-surface transition group-hover:scale-110 group-hover:bg-white">
        <PlusIcon className="size-6" />
      </span>
      <span className="font-semibold">הוספת ספק</span>
    </Link>
  );
}

function ProductRow({ title, products, suppliers, onOpen }: { title: string; products: Product[]; suppliers: Map<string, Supplier>; onOpen: (id: string) => void }) {
  return (
    <section className={container}>
      <SectionTitle title={title} />
      <Scroller>
        {products.map((product) => {
          const supplier = suppliers.get(product.supplierId);
          if (!supplier) return null;
          return (
            <div key={product.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[19%] lg:w-[15.5%]">
              <ProductCard product={product} supplier={supplier} onOpen={() => onOpen(product.id)} showSupplier />
            </div>
          );
        })}
      </Scroller>
    </section>
  );
}

function RecentOrders() {
  const { data: orders } = useOrders();
  const { data: catalog } = useCatalog();
  const replace = useCart((s) => s.replace);
  const navigate = useNavigate();
  const recent = (orders ?? []).slice(0, 3);
  if (recent.length === 0) return <div />;

  const reorder = (order: Order) => {
    const result = reorderToCart(order, catalog);
    replace(mergeItems(useCart.getState().items, result.items));
    toast.success(`${result.added} מוצרים נוספו לסל`, {
      description: result.priceChanges > 0 ? `שימו לב: המחיר של ${result.priceChanges} מוצרים השתנה מאז ההזמנה.` : result.missing > 0 ? `${result.missing} מוצרים כבר לא בקטלוג.` : undefined,
    });
    navigate("/cart");
  };

  return (
    <section>
      <SectionTitle
        title="הזמנות אחרונות"
        action={
          <Link to="/orders" className="text-[15px] font-semibold text-brand-600 hover:underline">
            לכל ההזמנות
          </Link>
        }
      />
      <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line">
        {recent.map((order) => (
          <div key={order.id} className="flex items-center gap-3 p-4 transition hover:bg-surface/60">
            <Link to={`/orders/${order.id}`} className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex -space-x-3 space-x-reverse">
                {order.supplierOrders.slice(0, 3).map((so) => (
                  <SupplierLogo key={so.supplierId} supplier={{ name: so.supplierName, category: so.supplierCategory, logoUrl: so.supplierLogoUrl }} size={36} className="rounded-full ring-2 ring-white" />
                ))}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-semibold">
                  הזמנה #{order.number}
                  <StatusBadge status={orderStatusSummary(order)} className="hidden sm:inline-flex" />
                </div>
                <div className="truncate text-sm text-muted">
                  {formatDate(order.createdAt)} · {order.supplierOrders.length} ספקים · {formatILS(order.total)}
                </div>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => reorder(order)}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-100 active:scale-95"
            >
              <ReorderIcon className="size-4" />
              הזמנה חוזרת
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function MonthlySpend() {
  const { data: stats } = useStats();
  if (!stats) return <div />;
  const max = Math.max(1, ...stats.bySupplier.map((s) => s.total));
  const diff = stats.lastMonth.total > 0 ? (stats.month.total - stats.lastMonth.total) / stats.lastMonth.total : null;
  return (
    <section>
      <SectionTitle title="הוצאות החודש" action={<Link to="/insights" className="text-[15px] font-semibold text-brand-600 hover:underline">לגרף המלא</Link>} />
      <div className="rounded-3xl bg-gradient-to-br from-ink to-[#2b2f36] p-5 text-white md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm text-white/70">
              <WalletIcon className="size-4" /> סה״כ הזמנות, כולל מע״מ
            </p>
            <p className="mt-1 text-4xl font-extrabold tabular">{formatILS(stats.month.total)}</p>
            <p className="mt-1 text-sm text-white/60">{stats.month.orders} הזמנות החודש</p>
          </div>
          {diff !== null && (
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", diff > 0 ? "bg-amber-400/20 text-amber-200" : "bg-brand-400/20 text-brand-200")}>
              {diff > 0 ? <TrendUpIcon className="size-3.5" /> : <TrendDownIcon className="size-3.5" />}
              {Math.abs(Math.round(diff * 100))}% מהחודש שעבר
            </span>
          )}
        </div>
        <div className="mt-5 space-y-3">
          {stats.bySupplier.slice(0, 5).map((s, i) => (
            <div key={s.supplierId}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="text-white/85">
                  {s.name}
                </span>
                <span className="font-semibold tabular">{formatILS(s.total)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-l from-brand-300 to-brand-500"
                  initial={{ width: 0 }}
                  animate={{ width: `${(s.total / max) * 100}%` }}
                  transition={{ delay: 0.2 + i * 0.08, duration: 0.7, ease: "easeOut" }}
                />
              </div>
            </div>
          ))}
          {stats.bySupplier.length === 0 && <p className="text-sm text-white/60">עוד אין הזמנות החודש.</p>}
        </div>
      </div>
    </section>
  );
}

function Onboarding() {
  const isTeam = useIsTeam();
  return (
    <div className={cn(container, "pt-8")}>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-brand-50 via-white to-amber-50 p-8 md:p-12"
      >
        <h2 className="max-w-lg text-3xl font-extrabold leading-tight md:text-4xl">החשבון שלכם בהקמה</h2>
        <p className="mt-3 max-w-lg text-lg text-muted">
          צוות Fetch מוסיף עכשיו את הספקים שלכם. בינתיים, העלו את המחירון (Excel) – והמערכת תקרא אותו לבד.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <LinkButton to="/manage/pricelist" size="lg">
            <SpreadsheetIcon className="size-5" /> העלאת מחירון
          </LinkButton>
          {isTeam && (
            <LinkButton to="/manage/suppliers/new" size="lg" variant="outline">
              <PlusIcon className="size-5" /> הוספת ספק
            </LinkButton>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className={cn(container, "space-y-8 pt-8")}>
      <div className="flex gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="size-16 shrink-0 rounded-full md:size-[72px]" />
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i}>
            <Skeleton className="aspect-[16/9] rounded-[22px]" />
            <Skeleton className="mt-3 h-5 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
