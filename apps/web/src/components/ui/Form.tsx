import { agorotToShekels, shekelsToAgorot } from "@fetch/shared";
import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/cn.ts";
import { ChevronDownIcon } from "../icons.tsx";

const inputBase =
  "w-full rounded-xl border border-line bg-surface/70 px-3.5 text-[15px] text-ink outline-none transition " +
  "placeholder:text-gray-400 hover:border-gray-300 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/10 " +
  "aria-[invalid=true]:border-red-400 aria-[invalid=true]:bg-red-50/40 disabled:opacity-60";

interface FieldProps {
  label?: ReactNode;
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: (id: string) => ReactNode;
}

/** Label + control + error. The child gets the generated id for the label. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-ink/80">
          {label}
        </label>
      )}
      {children(id)}
      {error ? <p className="text-sm text-red-600">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, invalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={cn(inputBase, "h-11", className)} {...props} />;
}

export function Textarea({ className, invalid, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea aria-invalid={invalid || undefined} className={cn(inputBase, "min-h-24 resize-y py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(inputBase, "h-11 appearance-none pe-10", className)} {...props}>
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: number | null;
  onValueChange: (value: number | null) => void;
  invalid?: boolean;
  suffix?: ReactNode;
}

/** A decimal input that lets the user type freely ("12." is fine) and reports numbers. */
export function NumberInput({ value, onValueChange, invalid, suffix, className, ...props }: NumberInputProps) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => {
    const parsed = text === "" ? null : Number(text);
    if (parsed !== value) setText(value === null ? "" : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync only when the value changes from outside
  }, [value]);
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        aria-invalid={invalid || undefined}
        className={cn(inputBase, "h-11 tabular", suffix ? "pe-10" : "", className)}
        value={text}
        onChange={(e) => {
          const next = e.target.value.replace(",", ".");
          if (!/^\d*\.?\d{0,3}$/.test(next)) return;
          setText(next);
          onValueChange(next === "" || next === "." ? null : Number(next));
        }}
        {...props}
      />
      {suffix && <span className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
    </div>
  );
}

/** Money input in shekels; the value is in agorot. */
export function MoneyInput({ value, onValueChange, ...props }: Omit<NumberInputProps, "suffix">) {
  return (
    <NumberInput
      {...props}
      suffix="₪"
      value={value === null ? null : agorotToShekels(value)}
      onValueChange={(shekels) => onValueChange(shekels === null ? null : shekelsToAgorot(shekels))}
    />
  );
}

export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; description?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 rounded-xl py-1 text-start">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </span>
      <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", checked ? "bg-brand-500" : "bg-gray-200")}>
        <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-all duration-200", checked ? "start-[22px]" : "start-0.5")} />
      </span>
    </button>
  );
}

export function Chip({ selected, onClick, children, className }: { selected: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition active:scale-95",
        selected ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-gray-300",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}
