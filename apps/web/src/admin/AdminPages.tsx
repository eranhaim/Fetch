import { BUSINESS_TYPES, adminBusinessCreateSchema, businessTypeLabel, formatDate, formatDateTime, formatILS, formatPhone, type AdminBusinessCreateInput, type AdminBusinessRow } from "@fetch/shared";
import { motion } from "motion/react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { BackIcon, ForwardIcon, ImagePlusIcon, PlusIcon, SearchIcon, SpinnerIcon, StoreIcon, TrashIcon } from "../components/icons.tsx";
import { Button, LinkButton } from "../components/ui/Button.tsx";
import { Badge, EmptyState, Skeleton, StatusBadge } from "../components/ui/Feedback.tsx";
import { Field, Input, Select } from "../components/ui/Form.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { api, errorMessage, fieldErrors } from "../lib/api.ts";
import { useMutation } from "@tanstack/react-query";
import { normalizeText } from "../lib/catalog.ts";
import { cn } from "../lib/cn.ts";
import {
  adminUploadImage,
  impersonate,
  useAdminBusiness,
  useAdminBusinesses,
  useAdminMe,
  useAdminOverview,
  useAdmins,
  useAudit,
  useCreateAdmin,
  useCreateBusiness,
  useDeleteAdmin,
  useSetBusinessPassword,
  useUpdateBusiness,
} from "./adminApi.ts";

function Title({ children, actions, back }: { children: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      {back && (
        <Link to={back} aria-label="חזרה" className="grid size-10 place-items-center rounded-full bg-white shadow-sm transition hover:bg-gray-50">
          <BackIcon className="size-5" />
        </Link>
      )}
      <h1 className="flex-1 text-2xl font-extrabold md:text-3xl">{children}</h1>
      {actions}
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-3xl bg-white p-5 shadow-card", className)}>{children}</div>;
}

/** The business avatar: its logo, or the first letter on a color. */
export function BusinessAvatar({ name, logoUrl, size = 44 }: { name: string; logoUrl: string; size?: number }) {
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-2xl font-bold text-white" style={{ width: size, height: size, background: `hsl(${hue} 55% 52%)`, fontSize: size * 0.42 }}>
      {logoUrl ? <img src={logoUrl} alt="" className="size-full object-cover" /> : name.trim().charAt(0)}
    </span>
  );
}

function StatCard({ label, value, tone }: { label: string; value: ReactNode; tone?: "warning" }) {
  return (
    <Card className="p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={cn("mt-1 text-2xl font-extrabold tabular", tone === "warning" && "text-amber-600")}>{value}</div>
    </Card>
  );
}

// ── Businesses ──────────────────────────────────────────────────────

export function BusinessesPage() {
  const { data: businesses, isPending } = useAdminBusinesses();
  const { data: overview } = useAdminOverview();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const q = normalizeText(query);
    return (businesses ?? []).filter((b) => !q || normalizeText(`${b.businessName} ${b.ownerName} ${b.email} ${b.phone}`).includes(q));
  }, [businesses, query]);

  return (
    <div>
      <Title actions={<LinkButton to="/admin/businesses/new"><PlusIcon className="size-4" /> עסק חדש</LinkButton>}>עסקים</Title>
      {overview && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="עסקים רשומים" value={overview.businesses} />
          <StatCard label="פעילים (30 יום)" value={overview.activeBusinesses} />
          <StatCard label="הזמנות החודש" value={overview.ordersThisMonth} />
          <StatCard label="היקף החודש" value={formatILS(overview.totalThisMonth)} />
          <StatCard label="ממתינות לשליחה" value={overview.pendingSends} tone={overview.pendingSends > 0 ? "warning" : undefined} />
        </div>
      )}
      <div className="relative mb-4 max-w-md">
        <SearchIcon className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש לפי שם, טלפון או אימייל" className="bg-white ps-10" aria-label="חיפוש עסקים" />
      </div>
      {isPending && <Skeleton className="h-80 rounded-3xl" />}
      {businesses && businesses.length === 0 && <EmptyState emoji="🏪" title="עוד אין עסקים" action={<LinkButton to="/admin/businesses/new">פתיחת עסק ראשון</LinkButton>} />}
      <div className="grid gap-3 lg:grid-cols-2">
        {visible.map((b, i) => (
          <motion.div key={b.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}>
            <BusinessRow business={b} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function BusinessRow({ business: b }: { business: AdminBusinessRow }) {
  return (
    <Link to={`/admin/businesses/${b.id}`} className="flex items-center gap-4 rounded-3xl bg-white p-4 shadow-card transition hover:shadow-pop">
      <BusinessAvatar name={b.businessName} logoUrl={b.logoUrl} size={52} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[17px] font-bold">{b.businessName}</span>
          {b.status === "suspended" && <Badge tone="danger">מושהה</Badge>}
        </div>
        <div className="truncate text-sm text-muted">
          {b.ownerName} · {businessTypeLabel(b.businessType)} · {formatPhone(b.phone)}
        </div>
        <div className="mt-1 truncate text-xs text-muted">
          {b.suppliers} ספקים · {b.products} מוצרים · {b.orders} הזמנות ({formatILS(b.ordersTotal)}){b.lastOrderAt && ` · אחרונה ${formatDate(b.lastOrderAt)}`}
        </div>
      </div>
      <ForwardIcon className="size-5 text-muted" />
    </Link>
  );
}

function AvatarUpload({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await adminUploadImage(file));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => input.current?.click()} className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-line bg-surface text-muted transition hover:border-brand-300">
      {value ? <img src={value} alt="" className="absolute inset-0 size-full object-cover" /> : busy ? <SpinnerIcon className="size-6 animate-spin" /> : <ImagePlusIcon className="size-7" />}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
    </button>
  );
}

const EMPTY_BUSINESS: AdminBusinessCreateInput = { businessName: "", ownerName: "", businessType: "restaurant", phone: "", email: "", deliveryAddress: "", taxId: "", password: "", logoUrl: "" };

export function NewBusinessPage() {
  const navigate = useNavigate();
  const create = useCreateBusiness();
  const [form, setForm] = useState<AdminBusinessCreateInput>(EMPTY_BUSINESS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof AdminBusinessCreateInput>(key: K, value: AdminBusinessCreateInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const submit = () => {
    const parsed = adminBusinessCreateSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      return;
    }
    create.mutate(form, {
      onSuccess: ({ business }) => {
        toast.success("העסק נפתח");
        navigate(`/admin/businesses/${business.id}`, { replace: true });
      },
      onError: (error) => {
        setErrors(fieldErrors(error));
        toast.error(errorMessage(error));
      },
    });
  };
  const field = (key: keyof AdminBusinessCreateInput, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label} error={errors[key]}>
      {(id) => <Input id={id} value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value)} invalid={!!errors[key]} {...props} />}
    </Field>
  );
  return (
    <div className="max-w-3xl">
      <Title back="/admin">עסק חדש</Title>
      <Card className="space-y-5 p-6">
        <div className="flex items-center gap-4">
          <AvatarUpload value={form.logoUrl ?? ""} onChange={(url) => set("logoUrl", url)} />
          <p className="text-sm text-muted">לוגו או תמונה של העסק (לא חובה)</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("businessName", "שם העסק")}
          <Field label="סוג העסק">
            {(id) => (
              <Select id={id} value={form.businessType} onChange={(e) => set("businessType", e.target.value as AdminBusinessCreateInput["businessType"])}>
                {BUSINESS_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.emoji} {t.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {field("ownerName", "שם בעל העסק")}
          {field("phone", "טלפון", { dir: "ltr", className: "text-end", inputMode: "tel" })}
          {field("email", "אימייל (שם המשתמש)", { dir: "ltr", className: "text-end", type: "email" })}
          {field("taxId", "מספר עוסק / ח.פ.", { dir: "ltr", className: "text-end" })}
          <div className="sm:col-span-2">{field("deliveryAddress", "כתובת למשלוחים")}</div>
          {field("password", "סיסמה ראשונית", { type: "text", autoComplete: "new-password" })}
        </div>
        <Button size="lg" onClick={submit} loading={create.isPending} className="w-full sm:w-auto">
          פתיחת העסק
        </Button>
      </Card>
    </div>
  );
}

export function BusinessDetailPage() {
  const { id = "" } = useParams();
  const { data, isPending, error } = useAdminBusiness(id);
  const update = useUpdateBusiness();
  const setPassword = useSetBusinessPassword();
  const [password, setPasswordValue] = useState("");
  const [entering, setEntering] = useState(false);
  const findPhotos = useMutation({ mutationFn: (businessId: string) => api<{ queued: number }>(`/admin/businesses/${businessId}/find-photos`, { method: "POST" }) });

  if (isPending) return <Skeleton className="h-96 rounded-3xl" />;
  if (error || !data) return <EmptyState emoji="🔍" title="העסק לא נמצא" text={error?.message} />;
  const { business: b, owner, suppliers, orders } = data;

  const enter = async () => {
    setEntering(true);
    try {
      await impersonate(id);
    } catch (e) {
      toast.error(errorMessage(e));
      setEntering(false);
    }
  };

  return (
    <div className="max-w-5xl">
      <Title
        back="/admin"
        actions={
          <>
            <Button variant="outline" loading={findPhotos.isPending} onClick={() => findPhotos.mutate(id, { onSuccess: (r) => toast.success(r.queued ? `מחפשים תמונות ל-${r.queued} מוצרים` : "לכל המוצרים יש תמונה"), onError: (e) => toast.error(errorMessage(e)) })}>
              <ImagePlusIcon className="size-4" /> חיפוש תמונות
            </Button>
            <Button onClick={() => void enter()} loading={entering}>
              <StoreIcon className="size-4" /> כניסה לחשבון העסק
            </Button>
          </>
        }
      >
        <span className="flex items-center gap-3">
          <BusinessAvatar name={b.businessName} logoUrl={b.logoUrl} size={48} />
          {b.businessName}
          {b.status === "suspended" && <Badge tone="danger">מושהה</Badge>}
        </span>
      </Title>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">פרטים</h2>
          <div className="flex items-center gap-4">
            <AvatarUpload value={b.logoUrl} onChange={(url) => update.mutate({ id, input: { logoUrl: url } }, { onSuccess: () => toast.success("הלוגו עודכן") })} />
            <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">בעלים</dt>
              <dd>{b.ownerName}</dd>
              <dt className="text-muted">סוג</dt>
              <dd>{businessTypeLabel(b.businessType)}</dd>
              <dt className="text-muted">טלפון</dt>
              <dd dir="ltr" className="text-end">{formatPhone(b.phone)}</dd>
              <dt className="text-muted">אימייל</dt>
              <dd dir="ltr" className="truncate text-end">{b.email}</dd>
              <dt className="text-muted">כתובת</dt>
              <dd>{b.deliveryAddress}</dd>
              <dt className="text-muted">נפתח</dt>
              <dd>{formatDate(b.createdAt)}</dd>
              <dt className="text-muted">כניסה אחרונה</dt>
              <dd>{owner?.lastLoginAt ? formatDateTime(owner.lastLoginAt) : "עוד לא נכנס"}</dd>
            </dl>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <Button
              variant={b.status === "active" ? "danger" : "secondary"}
              size="sm"
              loading={update.isPending}
              onClick={() =>
                (b.status === "suspended" || confirm(`להשהות את ${b.businessName}? המשתמשים ינותקו.`)) &&
                update.mutate({ id, input: { status: b.status === "active" ? "suspended" : "active" } }, { onError: (e) => toast.error(errorMessage(e)) })
              }
            >
              {b.status === "active" ? "השהיית החשבון" : "הפעלת החשבון מחדש"}
            </Button>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">סיסמה לבעל העסק</h2>
          <p className="text-sm text-muted">קביעת סיסמה חדשה מנתקת את כל המכשירים של בעל העסק.</p>
          <div className="flex gap-2">
            <Input value={password} onChange={(e) => setPasswordValue(e.target.value)} placeholder="סיסמה חדשה (8 תווים לפחות)" aria-label="סיסמה חדשה" />
            <Button
              loading={setPassword.isPending}
              disabled={password.length < 8}
              onClick={() =>
                setPassword.mutate(
                  { id, password },
                  {
                    onSuccess: () => {
                      toast.success("הסיסמה עודכנה");
                      setPasswordValue("");
                    },
                    onError: (e) => toast.error(errorMessage(e)),
                  },
                )
              }
            >
              שמירה
            </Button>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">
            ספקים <span className="font-normal text-muted">({suppliers.length} · {b.products} מוצרים)</span>
          </h2>
          <ul className="divide-y divide-line">
            {suppliers.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2">
                <SupplierLogo supplier={s} size={36} className="rounded-xl" />
                <span className="flex-1 truncate font-medium">{s.name}</span>
                {s.whatsappPhone ? <span className="text-xs text-muted" dir="ltr">{formatPhone(s.whatsappPhone)}</span> : <Badge tone="warning">חסר וואטסאפ</Badge>}
              </li>
            ))}
            {suppliers.length === 0 && <li className="py-4 text-sm text-muted">אין ספקים. היכנסו לחשבון כדי להקים קטלוג, או ייבאו מאקסל.</li>}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">הזמנות אחרונות</h2>
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="font-semibold">#{o.number}</span>
                <span className="text-muted">{formatDateTime(o.createdAt)}</span>
                <span className="flex-1 truncate text-muted">{o.supplierOrders.map((s) => s.supplierName).join(", ")}</span>
                <StatusBadge detailed status={o.supplierOrders[0]?.status ?? "pending_send"} className="hidden sm:inline-flex" />
                <span className="font-semibold tabular">{formatILS(o.total)}</span>
              </li>
            ))}
            {orders.length === 0 && <li className="py-4 text-sm text-muted">עוד אין הזמנות.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ── Admins ──────────────────────────────────────────────────────────

export function AdminsPage() {
  const { data: admins, isPending } = useAdmins();
  const { data: me } = useAdminMe();
  const create = useCreateAdmin();
  const remove = useDeleteAdmin();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () =>
    create.mutate(form, {
      onSuccess: () => {
        toast.success("המנהל נוסף");
        setForm({ name: "", email: "", password: "" });
        setErrors({});
      },
      onError: (error) => {
        setErrors(fieldErrors(error));
        toast.error(errorMessage(error));
      },
    });

  return (
    <div className="max-w-4xl">
      <Title>מנהלים</Title>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <Card>
          {isPending && <Skeleton className="h-40" />}
          <ul className="divide-y divide-line">
            <li className="flex items-center gap-3 py-3">
              <BusinessAvatar name="מנהל ראשי" logoUrl="" size={40} />
              <div className="flex-1">
                <div className="font-semibold">מנהל ראשי</div>
                <div className="text-sm text-muted">נכנס עם הסיסמה מקובץ ההגדרות (ADMIN_PASSWORD)</div>
              </div>
            </li>
            {admins?.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <BusinessAvatar name={a.name} logoUrl="" size={40} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{a.name}</div>
                  <div className="truncate text-sm text-muted" dir="ltr">
                    {a.email}
                  </div>
                  <div className="text-xs text-muted">
                    {a.lastLoginAt ? `כניסה אחרונה ${formatDateTime(a.lastLoginAt)}` : "עוד לא נכנס"}
                    {a.createdBy && ` · נוסף ע״י ${a.createdBy}`}
                  </div>
                </div>
                {me?.name !== a.name && (
                  <Button variant="ghost" size="icon" aria-label={`מחיקת ${a.name}`} onClick={() => confirm(`למחוק את ${a.name}?`) && remove.mutate(a.id, { onError: (e) => toast.error(errorMessage(e)) })}>
                    <TrashIcon className="size-4 text-red-500" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">הוספת מנהל</h2>
          <Field label="שם" error={errors.name}>
            {(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          </Field>
          <Field label="אימייל" error={errors.email}>
            {(id) => <Input id={id} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" dir="ltr" className="text-end" />}
          </Field>
          <Field label="סיסמה" error={errors.password}>
            {(id) => <Input id={id} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} type="text" autoComplete="new-password" />}
          </Field>
          <Button className="w-full" onClick={submit} loading={create.isPending}>
            <PlusIcon className="size-4" /> הוספה
          </Button>
        </Card>
      </div>
    </div>
  );
}

// ── Audit log ───────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  "business.create": "פתיחת עסק",
  "business.update": "עדכון עסק",
  "business.suspended": "השהיית עסק",
  "business.active": "הפעלת עסק",
  "business.set_password": "קביעת סיסמה",
  "business.impersonate": "כניסה לחשבון עסק",
  "business.find_photos": "חיפוש תמונות",
  "admin.create": "הוספת מנהל",
  "admin.delete": "מחיקת מנהל",
};

export function AuditPage() {
  const { data: entries, isPending } = useAudit();
  return (
    <div className="max-w-4xl">
      <Title>יומן פעולות</Title>
      <Card className="p-0">
        {isPending && <Skeleton className="m-5 h-40" />}
        <ul className="divide-y divide-line">
          {entries?.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-5 py-3 text-sm">
              <span className="font-semibold">{ACTION_LABELS[e.action] ?? e.action}</span>
              {e.details && <span className="text-muted">{e.details}</span>}
              <span className="ms-auto text-muted">
                {e.adminName} · {formatDateTime(e.createdAt)}
              </span>
              {e.targetType === "account" && (
                <Link to={`/admin/businesses/${e.targetId}`} className="w-full text-xs text-brand-600 hover:underline">
                  לעסק
                </Link>
              )}
            </li>
          ))}
          {entries?.length === 0 && <li className="p-5 text-muted">עוד אין פעולות.</li>}
        </ul>
      </Card>
    </div>
  );
}
