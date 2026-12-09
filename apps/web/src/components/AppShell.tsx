import { formatILS } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { BRAND } from "../lib/brand.ts";
import { useCartSummary } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../lib/queries.ts";
import { CartIcon, HomeIcon, LogoMark, MapPinIcon, OrdersIcon, ReceiptIcon, SearchIcon, SettingsIcon, StoreIcon, TrendUpIcon } from "./icons.tsx";
import { container } from "./ui/Page.tsx";

const NAV = [
  { to: "/", label: "בית", icon: HomeIcon, end: true },
  { to: "/orders", label: "הזמנות", icon: OrdersIcon, end: false },
  { to: "/manage", label: "מחירון", icon: StoreIcon, end: false },
  { to: "/invoices", label: "חשבוניות", icon: ReceiptIcon, end: false },
  { to: "/insights", label: "מעקב", icon: TrendUpIcon, end: false },
  { to: "/settings", label: "חשבון", icon: SettingsIcon, end: false },
] as const;

/** Phones: 5 tabs (the account page links to the others). */
const MOBILE_NAV = NAV.filter((n) => n.to !== "/insights");

/** Pages without the floating cart bar. */
const NO_CART_BAR = ["/cart", "/checkout", "/manage", "/settings", "/invoices", "/insights"];

export function AppShell() {
  const { pathname } = useLocation();
  const showCartBar = !NO_CART_BAR.some((p) => pathname.startsWith(p));
  return (
    <div className="min-h-dvh bg-white">
      <TeamBanner />
      <DesktopHeader />
      <main className="pb-40 md:pb-28">
        <Outlet />
      </main>
      {showCartBar && <CartBar />}
      <MobileNav />
      <ScrollRestoration />
    </div>
  );
}

function DesktopHeader() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const cart = useCartSummary();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <header className="sticky top-0 z-40 hidden border-b border-line/70 bg-white/85 backdrop-blur-xl md:block">
      <div className={cn(container, "flex h-[72px] items-center gap-6")}>
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <LogoMark className="size-9" />
          <span className="text-xl font-extrabold tracking-tight">{BRAND.name}</span>
        </Link>

        {me && (
          <div className="hidden min-w-0 items-center gap-2 rounded-full bg-surface px-3.5 py-2 text-sm lg:flex">
            <MapPinIcon className="size-4 shrink-0 text-brand-600" />
            <span className="truncate font-medium">{me.account.businessName}</span>
            <span className="text-muted">·</span>
            <span className="max-w-48 truncate text-muted">{me.account.deliveryAddress}</span>
          </div>
        )}

        {pathname !== "/search" && (
          <form onSubmit={submit} className="relative max-w-md flex-1">
            <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש מוצרים וספקים"
              aria-label="חיפוש מוצרים וספקים"
              className="h-11 w-full rounded-full bg-surface ps-11 pe-4 text-[15px] outline-none transition placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-brand-500/30"
            />
          </form>
        )}

        <nav className="ms-auto flex items-center gap-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn("rounded-full px-3 py-2 text-[15px] font-medium transition xl:px-4", isActive ? "bg-brand-50 text-brand-700" : "text-ink/75 hover:bg-surface hover:text-ink")
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/cart"
            className={cn(
              "ms-2 flex h-11 items-center gap-2 rounded-full px-4 font-semibold transition",
              cart.itemCount > 0 ? "bg-brand-500 text-white shadow-float hover:bg-brand-600" : "bg-surface text-ink hover:bg-gray-200",
            )}
          >
            <CartIcon className="size-[18px]" />
            {cart.itemCount > 0 ? <span className="tabular">{formatILS(cart.totals.total)}</span> : <span>הסל</span>}
          </Link>
        </nav>
      </div>
    </header>
  );
}

function MobileNav() {
  const cart = useCartSummary();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-white/90 backdrop-blur-xl md:hidden">
      <div className="grid h-16 grid-cols-5">
        {MOBILE_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium">
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="nav-pill" className="absolute top-1.5 h-8 w-14 rounded-full bg-brand-50" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <Icon className={cn("relative size-[22px] transition", isActive ? "text-brand-600" : "text-ink/55")} strokeWidth={isActive ? 2.4 : 2} />
                <span className={cn("relative", isActive ? "text-brand-700" : "text-ink/55")}>{label}</span>
                {to === "/" && cart.itemCount > 0 && !isActive && <span className="absolute end-[30%] top-2 size-2 rounded-full bg-brand-500" />}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** The floating "view cart" bar (Wolt style). */
function CartBar() {
  const cart = useCartSummary();
  const visible = cart.itemCount > 0;
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-3 md:bottom-6"
        >
          <Link
            to="/cart"
            className="mx-auto flex h-14 max-w-md items-center gap-3 rounded-2xl bg-brand-500 px-4 text-white shadow-float transition hover:bg-brand-600 active:scale-[0.98]"
          >
            <motion.span
              key={cart.itemCount}
              initial={{ scale: 1.5 }}
              animate={{ scale: 1 }}
              className="grid size-8 place-items-center rounded-full bg-white/20 text-sm font-bold tabular"
            >
              {cart.itemCount}
            </motion.span>
            <span className="flex-1 text-[16px] font-semibold">
              לצפייה בסל
              <span className="ms-2 text-sm font-normal text-white/80">
                {cart.groups.length} {cart.groups.length === 1 ? "ספק" : "ספקים"}
              </span>
            </span>
            <span className="text-[16px] font-bold tabular">{formatILS(cart.totals.total)}</span>
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Shown when a Fetch admin entered the account: full editing of suppliers and details. */
function TeamBanner() {
  const { data: me } = useMe();
  if (!me?.managedBy) return null;
  return (
    <div className="relative z-50 flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-center text-[13px] text-white">
      <span className="size-2 rounded-full bg-amber-400" />
      מצב צוות Fetch ({me.managedBy}) · עריכה מלאה של {me.account.businessName}
    </div>
  );
}
