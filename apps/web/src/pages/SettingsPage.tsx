import { BUSINESS_TYPES, businessTypeLabel, formatPhone, type AccountUpdateInput, type BusinessType } from "@fetch/shared";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { ForwardIcon, LogoutIcon, ReceiptIcon, SpreadsheetIcon, TrendUpIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Field, FormSection, Input, NumberInput, Select } from "../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { errorMessage, fieldErrors } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useLogout, useMe, useUpdateAccount } from "../lib/queries.ts";
import { useIsTeam } from "../lib/queries-extra.ts";
import { Employees } from "../components/Employees.tsx";

/** Account page. Business details are shown read-only; the Fetch team edits them (partners' request). */
export function SettingsPage() {
  const { data: me } = useMe();
  const isTeam = useIsTeam();
  const logout = useLogout();
  const account = me!.account;

  return (
    <Page>
      <PageHeader title="החשבון שלי" subtitle={account.businessName} />
      <div className={cn(container, "grid max-w-4xl gap-5 pt-3")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <QuickLink to="/manage" icon={<SpreadsheetIcon className="size-5" />} title="ספקים ומחירון" text="מוצרים, מחירים והעלאת מחירון" />
          <QuickLink to="/invoices" icon={<ReceiptIcon className="size-5" />} title="החשבוניות שלי" text="צילום, תיוק ושליחה לרו״ח" />
          <QuickLink to="/insights" icon={<TrendUpIcon className="size-5" />} title="מעקב הוצאות" text="גרף חודשי ושנתי" />
        </div>

        {isTeam ? (
          <EditDetails />
        ) : (
          <FormSection title="פרטי העסק" description="לשינוי פרטים, פנו לצוות Fetch.">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <Detail label="שם העסק" value={account.businessName} />
              <Detail label="סוג העסק" value={businessTypeLabel(account.businessType)} />
              <Detail label="בעל העסק" value={account.ownerName} />
              <Detail label="מספר עוסק / ח.פ." value={account.taxId || "—"} />
              <Detail label="טלפון" value={formatPhone(account.phone)} ltr />
              <Detail label="אימייל" value={account.email} ltr />
              <Detail label="כתובת למשלוחים" value={account.deliveryAddress} />
            </dl>
          </FormSection>
        )}

        {(isTeam || me!.user.role === "owner") && <Employees />}

        <FormSection title="משתמש">
          <p className="text-[15px]">
            {me!.user.name} · <span dir="ltr">{me!.user.email}</span>
          </p>
          <Button variant="danger" onClick={() => logout.mutate()} loading={logout.isPending}>
            <LogoutIcon className="size-4" /> התנתקות
          </Button>
        </FormSection>
      </div>
    </Page>
  );
}

function QuickLink({ to, icon, title, text }: { to: string; icon: ReactNode; title: string; text: string }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-2xl border border-line p-4 transition hover:border-brand-300 hover:shadow-card">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block truncate text-sm text-muted">{text}</span>
      </span>
      <ForwardIcon className="size-4 text-muted transition group-hover:-translate-x-0.5" />
    </Link>
  );
}

function Detail({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-[15px] font-medium" dir={ltr ? "ltr" : undefined} style={ltr ? { textAlign: "right" } : undefined}>
        {value}
      </dd>
    </div>
  );
}

/** Only in team mode (a Fetch admin entered the account). */
function EditDetails() {
  const { data: me } = useMe();
  const update = useUpdateAccount();
  const account = me!.account;
  const [form, setForm] = useState({
    businessName: account.businessName,
    ownerName: account.ownerName,
    businessType: account.businessType,
    phone: formatPhone(account.phone),
    email: account.email,
    deliveryAddress: account.deliveryAddress,
    taxId: account.taxId,
  });
  const [vatPercent, setVatPercent] = useState<number | null>(Math.round(account.vatRate * 1000) / 10);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const save = () => {
    const input: AccountUpdateInput = { ...form, businessType: form.businessType as BusinessType, vatRate: (vatPercent ?? 18) / 100 };
    update.mutate(input, {
      onSuccess: () => toast.success("הפרטים נשמרו"),
      onError: (error) => {
        setErrors(fieldErrors(error));
        toast.error(errorMessage(error));
      },
    });
  };
  const text = (key: keyof typeof form, label: string, ltr = false, wide = false) => (
    <Field label={label} error={errors[key]} className={wide ? "sm:col-span-2" : undefined}>
      {(id) => <Input id={id} value={form[key]} onChange={(e) => set(key, e.target.value)} dir={ltr ? "ltr" : undefined} className={ltr ? "text-end" : undefined} />}
    </Field>
  );
  return (
    <FormSection title="פרטי העסק" description="מצב צוות Fetch: עריכה">
      <div className="grid gap-4 sm:grid-cols-2">
        {text("businessName", "שם העסק")}
        <Field label="סוג העסק">
          {(id) => (
            <Select id={id} value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
              {BUSINESS_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {text("ownerName", "שם בעל העסק")}
        {text("taxId", "מספר עוסק / ח.פ.", true)}
        {text("phone", "טלפון", true)}
        {text("email", "אימייל", true)}
        {text("deliveryAddress", "כתובת למשלוחים", false, true)}
        <Field label="שיעור מע״מ" error={errors.vatRate}>
          {(id) => <NumberInput id={id} value={vatPercent} onValueChange={setVatPercent} suffix="%" />}
        </Field>
      </div>
      <Button onClick={save} loading={update.isPending}>
        שמירת השינויים
      </Button>
    </FormSection>
  );
}
