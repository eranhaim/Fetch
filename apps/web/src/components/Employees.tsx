import { formatDateTime, formatPhone } from "@fetch/shared";
import { useState } from "react";
import { toast } from "sonner";
import { PlusIcon, TrashIcon } from "./icons.tsx";
import { Button } from "./ui/Button.tsx";
import { Field, FormSection, Input } from "./ui/Form.tsx";
import { errorMessage, fieldErrors } from "../lib/api.ts";
import { useAddEmployee, useRemoveEmployee, useTeam } from "../lib/queries-extra.ts";

/** The owner adds employees (chef, bartender...). Their orders wait for the owner's approval. */
export function Employees() {
  const { data: users } = useTeam();
  const add = useAddEmployee();
  const remove = useRemoveEmployee();
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const submit = () =>
    add.mutate(form, {
      onSuccess: () => {
        toast.success("העובד נוסף. שלחו לו את הטלפון והסיסמה לכניסה.");
        setForm({ name: "", phone: "", email: "", password: "" });
      },
      onError: (error) => {
        setErrors(fieldErrors(error));
        toast.error(errorMessage(error));
      },
    });

  return (
    <FormSection title="עובדים" description="עובדים מכינים הזמנות, ואתם מאשרים בלחיצה לפני שהן נשלחות לספקים.">
      <ul className="divide-y divide-line">
        {users?.map((u) => (
          <li key={u.id} className="flex items-center gap-3 py-2.5">
            <span className="grid size-10 place-items-center rounded-full bg-surface font-bold">{u.name.charAt(0)}</span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                {u.name} {u.role === "owner" && <span className="text-sm text-muted">(בעל העסק)</span>}
              </div>
              <div className="text-sm text-muted" dir="ltr" style={{ textAlign: "right" }}>
                {formatPhone(u.phone)}
                {u.lastLoginAt ? ` · ${formatDateTime(u.lastLoginAt)}` : ""}
              </div>
            </div>
            {u.role === "member" && (
              <Button variant="ghost" size="icon" aria-label={`הסרת ${u.name}`} onClick={() => confirm(`להסיר את ${u.name}?`) && remove.mutate(u.id, { onError: (e) => toast.error(errorMessage(e)) })}>
                <TrashIcon className="size-4 text-red-500" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="שם" error={errors.name}>
          {(id) => <Input id={id} value={form.name} onChange={(e) => set("name", e.target.value)} />}
        </Field>
        <Field label="טלפון (לכניסה)" error={errors.phone}>
          {(id) => <Input id={id} value={form.phone} onChange={(e) => set("phone", e.target.value)} dir="ltr" className="text-end" inputMode="tel" />}
        </Field>
        <Field label="אימייל (לא חובה)" error={errors.email}>
          {(id) => <Input id={id} value={form.email} onChange={(e) => set("email", e.target.value)} dir="ltr" className="text-end" />}
        </Field>
        <Field label="סיסמה" error={errors.password}>
          {(id) => <Input id={id} value={form.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" />}
        </Field>
      </div>
      <Button onClick={submit} loading={add.isPending}>
        <PlusIcon className="size-4" /> הוספת עובד
      </Button>
    </FormSection>
  );
}
