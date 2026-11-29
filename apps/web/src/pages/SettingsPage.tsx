import { BUSINESS_TYPES, formatPhone, type AccountUpdateInput, type BusinessType } from "@fetch/shared";
import { useState } from "react";
import { toast } from "sonner";
import { LogoutIcon, SmartphoneIcon, WhatsAppIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Badge } from "../components/ui/Feedback.tsx";
import { Field, FormSection, Input, NumberInput, Select } from "../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { errorMessage, fieldErrors } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useLogout, useMe, useUpdateAccount } from "../lib/queries.ts";

export function SettingsPage() {
  const { data: me } = useMe();
  const update = useUpdateAccount();
  const logout = useLogout();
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

  return (
    <Page>
      <PageHeader title="החשבון שלי" subtitle={account.businessName} />
      <div className={cn(container, "grid max-w-4xl gap-5 pt-3")}>
        <FormSection title="פרטי העסק">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="שם העסק" error={errors.businessName}>
              {(id) => <Input id={id} value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />}
            </Field>
            <Field label="סוג העסק">
              {(id) => (
                <Select id={id} value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji} {t.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="שם בעל העסק" error={errors.ownerName}>
              {(id) => <Input id={id} value={form.ownerName} onChange={(e) => set("ownerName", e.target.value)} />}
            </Field>
            <Field label="מספר עוסק / ח.פ." error={errors.taxId}>
              {(id) => <Input id={id} value={form.taxId} onChange={(e) => set("taxId", e.target.value)} dir="ltr" className="text-end" />}
            </Field>
            <Field label="טלפון" error={errors.phone}>
              {(id) => <Input id={id} value={form.phone} onChange={(e) => set("phone", e.target.value)} dir="ltr" className="text-end" />}
            </Field>
            <Field label="אימייל" error={errors.email}>
              {(id) => <Input id={id} value={form.email} onChange={(e) => set("email", e.target.value)} dir="ltr" className="text-end" />}
            </Field>
            <Field label="כתובת למשלוחים" error={errors.deliveryAddress} className="sm:col-span-2">
              {(id) => <Input id={id} value={form.deliveryAddress} onChange={(e) => set("deliveryAddress", e.target.value)} />}
            </Field>
            <Field label="שיעור מע״מ" hint="משתנה רק כשהחוק משתנה" error={errors.vatRate}>
              {(id) => <NumberInput id={id} value={vatPercent} onValueChange={setVatPercent} suffix="%" />}
            </Field>
          </div>
          <Button onClick={save} loading={update.isPending}>
            שמירת השינויים
          </Button>
        </FormSection>

        <FormSection title="חיבור וואטסאפ" description="שליחה אוטומטית של הזמנות מהמספר שלכם">
          <div className="flex items-center gap-4 rounded-2xl bg-surface p-4">
            <span className="grid size-12 place-items-center rounded-2xl bg-whatsapp/15 text-whatsapp-dark">
              <WhatsAppIcon className="size-7" />
            </span>
            <div className="flex-1">
              <div className="flex items-center gap-2 font-semibold">
                שליחה אוטומטית <Badge tone="info">בקרוב</Badge>
              </div>
              <p className="text-sm text-muted">תסרקו קוד QR מהטלפון, וכל הזמנה תישלח לבד לכל ספק. עד אז: לחיצה על "שליחה בוואטסאפ" בכל הזמנה.</p>
            </div>
            <SmartphoneIcon className="hidden size-6 text-muted sm:block" />
          </div>
        </FormSection>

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
