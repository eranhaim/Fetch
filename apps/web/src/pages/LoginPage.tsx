import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { EyeIcon, EyeOffIcon, WarningIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Field, Input } from "../components/ui/Form.tsx";
import { useLogin } from "../lib/queries.ts";

export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate({ identifier, password }, { onSuccess: () => navigate(from, { replace: true }) });
  };

  return (
    <AuthLayout title="ברוכים השבים 👋" subtitle="התחברו כדי להזמין מכל הספקים שלכם במקום אחד.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="אימייל או טלפון">
          {(id) => <Input id={id} value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" placeholder="name@business.co.il" dir="ltr" className="text-end" required />}
        </Field>
        <Field label="סיסמה">
          {(id) => (
            <div className="relative">
              <Input id={id} type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="pe-11" required />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "הסתרת הסיסמה" : "הצגת הסיסמה"} className="absolute end-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-gray-100">
                {showPassword ? <EyeOffIcon className="size-[18px]" /> : <EyeIcon className="size-[18px]" />}
              </button>
            </div>
          )}
        </Field>

        {login.error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">
            <WarningIcon className="size-4 shrink-0" />
            {login.error.message}
          </div>
        )}

        <Button type="submit" size="lg" loading={login.isPending} className="w-full">
          התחברות
        </Button>
      </form>

      <p className="mt-6 text-center text-muted">
        עוד אין לכם חשבון?{" "}
        <Link to="/register" className="font-semibold text-brand-600 hover:underline">
          הרשמה לעסק חדש
        </Link>
      </p>

      {import.meta.env.DEV && (
        <button
          type="button"
          onClick={() => {
            setIdentifier("demo@fetch.co.il");
            setPassword("demo1234");
          }}
          className="mt-6 w-full rounded-xl border border-dashed border-brand-300 bg-brand-50/60 px-4 py-3 text-sm text-brand-800 transition hover:bg-brand-50"
        >
          🧪 חשבון הדגמה: demo@fetch.co.il · demo1234 (לחצו למילוי)
        </button>
      )}
    </AuthLayout>
  );
}
