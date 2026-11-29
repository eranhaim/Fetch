import { BUSINESS_TYPES, registerSchema, type RegisterInput } from "@fetch/shared";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { WarningIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Field, Input } from "../components/ui/Form.tsx";
import { fieldErrors } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useRegister } from "../lib/queries.ts";

const EMPTY: RegisterInput = {
  businessName: "",
  ownerName: "",
  businessType: "cafe",
  phone: "",
  email: "",
  deliveryAddress: "",
  taxId: "",
  password: "",
};

export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const [form, setForm] = useState<RegisterInput>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof RegisterInput>(key: K, value: RegisterInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      return;
    }
    register.mutate(form, {
      onSuccess: () => navigate("/", { replace: true }),
      onError: (error) => setErrors(fieldErrors(error)),
    });
  };

  return (
    <AuthLayout wide title="פתיחת חשבון לעסק" subtitle="כמה פרטים, ואתם בפנים. את הספקים והמוצרים נוסיף מיד אחר כך.">
      <form onSubmit={submit} className="space-y-5" noValidate>
        <div>
          <span className="mb-2 block text-sm font-medium text-ink/80">סוג העסק</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {BUSINESS_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                onClick={() => set("businessType", type.id)}
                aria-pressed={form.businessType === type.id}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-[13px] font-medium transition active:scale-95",
                  form.businessType === type.id ? "border-brand-500 bg-brand-50 text-brand-800 ring-2 ring-brand-500/20" : "border-line hover:border-gray-300",
                )}
              >
                <span className="text-2xl">{type.emoji}</span>
                <span className="text-center leading-tight">{type.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="שם העסק" error={errors.businessName}>
            {(id) => <Input id={id} value={form.businessName} onChange={(e) => set("businessName", e.target.value)} invalid={!!errors.businessName} placeholder="קפה בשדרה" />}
          </Field>
          <Field label="שם בעל העסק" error={errors.ownerName}>
            {(id) => <Input id={id} value={form.ownerName} onChange={(e) => set("ownerName", e.target.value)} invalid={!!errors.ownerName} autoComplete="name" />}
          </Field>
          <Field label="טלפון נייד" error={errors.phone}>
            {(id) => <Input id={id} value={form.phone} onChange={(e) => set("phone", e.target.value)} invalid={!!errors.phone} inputMode="tel" autoComplete="tel" dir="ltr" className="text-end" placeholder="050-0000000" />}
          </Field>
          <Field label="אימייל" error={errors.email}>
            {(id) => <Input id={id} value={form.email} onChange={(e) => set("email", e.target.value)} invalid={!!errors.email} type="email" autoComplete="email" dir="ltr" className="text-end" />}
          </Field>
          <Field label="כתובת למשלוחים" error={errors.deliveryAddress} className="sm:col-span-2">
            {(id) => <Input id={id} value={form.deliveryAddress} onChange={(e) => set("deliveryAddress", e.target.value)} invalid={!!errors.deliveryAddress} autoComplete="street-address" placeholder="רחוב, מספר, עיר" />}
          </Field>
          <Field label="מספר עוסק / ח.פ." error={errors.taxId} hint="לא חובה">
            {(id) => <Input id={id} value={form.taxId} onChange={(e) => set("taxId", e.target.value)} invalid={!!errors.taxId} inputMode="numeric" dir="ltr" className="text-end" />}
          </Field>
          <Field label="סיסמה" error={errors.password} hint="לפחות 8 תווים">
            {(id) => <Input id={id} value={form.password} onChange={(e) => set("password", e.target.value)} invalid={!!errors.password} type="password" autoComplete="new-password" />}
          </Field>
        </div>

        {register.error && !Object.keys(fieldErrors(register.error)).length && (
          <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">
            <WarningIcon className="size-4 shrink-0" />
            {register.error.message}
          </div>
        )}

        <Button type="submit" size="lg" loading={register.isPending} className="w-full">
          יצירת החשבון
        </Button>
      </form>

      <p className="mt-6 text-center text-muted">
        כבר יש לכם חשבון?{" "}
        <Link to="/login" className="font-semibold text-brand-600 hover:underline">
          התחברות
        </Link>
      </p>
    </AuthLayout>
  );
}
