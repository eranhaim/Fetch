import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "../../lib/cn.ts";
import { SpinnerIcon } from "../icons.tsx";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "whatsapp" | "dark";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-brand-500 text-white shadow-sm shadow-brand-600/20 hover:bg-brand-600",
  secondary: "bg-surface text-ink hover:bg-gray-200/80",
  ghost: "text-ink hover:bg-surface",
  outline: "border border-line bg-white text-ink hover:bg-surface",
  danger: "bg-red-50 text-red-600 hover:bg-red-100",
  whatsapp: "bg-whatsapp text-white shadow-sm shadow-green-700/20 hover:bg-whatsapp-dark",
  dark: "bg-ink text-white hover:bg-black",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm rounded-xl",
  md: "h-11 px-4.5 text-[15px] rounded-xl",
  lg: "h-13 px-6 text-base rounded-2xl",
  icon: "size-10 rounded-full",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition duration-150",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  children?: ReactNode;
}

export function Button({ variant, size, loading, className, children, disabled, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading && <SpinnerIcon className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function LinkButton({ variant, size, className, ...props }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
