import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router";
import { LogoMark, LogoutIcon, OrdersIcon, StoreIcon, UserIcon, WarningIcon, WhatsAppIcon } from "../components/icons.tsx";
import { AdminWhatsAppPage } from "./AdminWhatsApp.tsx";
import { Button } from "../components/ui/Button.tsx";
import { FullScreenLoader } from "../components/ui/Feedback.tsx";
import { Field, Input } from "../components/ui/Form.tsx";
import { BRAND } from "../lib/brand.ts";
import { cn } from "../lib/cn.ts";
import { useAdminLogin, useAdminLogout, useAdminMe } from "./adminApi.ts";
import { AdminsPage, AuditPage, BusinessDetailPage, BusinessesPage, NewBusinessPage } from "./AdminPages.tsx";

/** The platform admin panel (spec section 18), at /admin. */
export function AdminApp() {
  const { data: me, isPending } = useAdminMe();
  if (isPending) return <FullScreenLoader />;
  if (!me) return <AdminLogin />;

  return (
    <div className="min-h-dvh bg-surface md:grid md:grid-cols-[250px_1fr]">
      <AdminSidebar name={me.name} />
      <main className="min-w-0 p-4 pb-24 md:p-8">
        <Routes>
          <Route index element={<BusinessesPage />} />
          <Route path="businesses/new" element={<NewBusinessPage />} />
          <Route path="businesses/:id" element={<BusinessDetailPage />} />
          <Route path="admins" element={<AdminsPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="whatsapp" element={<AdminWhatsAppPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  );
}

const NAV = [
  { to: "/admin", label: "עסקים", icon: StoreIcon, end: true },
  { to: "/admin/admins", label: "מנהלים", icon: UserIcon, end: false },
  { to: "/admin/whatsapp", label: "בוט וואטסאפ", icon: WhatsAppIcon, end: false },
  { to: "/admin/audit", label: "יומן פעולות", icon: OrdersIcon, end: false },
];

function AdminSidebar({ name }: { name: string }) {
  const logout = useAdminLogout();
  return (
    <aside className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-ink p-3 text-white md:h-dvh md:flex-col md:items-stretch md:gap-1 md:border-0 md:p-5">
      <div className="flex items-center gap-2.5 md:mb-8">
        <LogoMark className="size-9" />
        <div className="hidden md:block">
          <div className="text-lg font-extrabold">{BRAND.name}</div>
          <div className="text-xs text-white/50">ניהול מערכת</div>
        </div>
      </div>
      <nav className="no-scrollbar flex flex-1 gap-1 overflow-x-auto md:flex-col">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => cn("flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition", isActive ? "bg-white/15 text-white" : "text-white/65 hover:bg-white/10 hover:text-white")}
          >
            <Icon className="size-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="hidden text-sm text-white/60 md:block">מחובר: {name}</div>
      <button type="button" onClick={() => logout.mutate()} aria-label="התנתקות" className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-white/70 transition hover:bg-white/10 hover:text-white">
        <LogoutIcon className="size-[18px]" />
        <span className="hidden md:inline">התנתקות</span>
      </button>
    </aside>
  );
}

function AdminLogin() {
  const login = useAdminLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate({ email, password });
  };
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink p-5">
      <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(#fff 1.5px, transparent 1.5px)", backgroundSize: "24px 24px" }} />
      <motion.div className="absolute -top-40 start-1/4 size-[36rem] rounded-full bg-brand-500/25 blur-3xl" animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 9, repeat: Infinity }} />
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="relative w-full max-w-sm space-y-4 rounded-[28px] bg-white p-7 shadow-pop"
      >
        <div className="flex items-center gap-3">
          <LogoMark className="size-11" />
          <div>
            <h1 className="text-xl font-extrabold">{BRAND.name} · ניהול</h1>
            <p className="text-sm text-muted">כניסה לצוות בלבד</p>
          </div>
        </div>
        <Field label="אימייל" hint="מנהל ראשי: השאירו ריק">
          {(id) => <Input id={id} value={email} onChange={(e) => setEmail(e.target.value)} type="email" dir="ltr" className="text-end" autoComplete="username" />}
        </Field>
        <Field label="סיסמה">
          {(id) => <Input id={id} value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" autoFocus />}
        </Field>
        {login.error && (
          <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <WarningIcon className="size-4" /> {login.error.message}
          </p>
        )}
        <Button type="submit" size="lg" variant="dark" className="w-full" loading={login.isPending}>
          כניסה
        </Button>
      </motion.form>
    </div>
  );
}
