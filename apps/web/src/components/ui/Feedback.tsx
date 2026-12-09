import { ownerStatusMeta, supplierOrderStatusMeta, type StatusTone } from "@fetch/shared";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { SpinnerIcon } from "../icons.tsx";

export function Spinner({ className }: { className?: string }) {
  return <SpinnerIcon className={cn("size-6 animate-spin text-brand-500", className)} />;
}

export function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <Spinner className="size-8" />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-gray-100", className)} />;
}

export function EmptyState({ emoji, title, text, action, className }: { emoji: string; title: string; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex flex-col items-center px-6 py-16 text-center", className)}
    >
      <motion.div
        className="mb-5 grid size-24 place-items-center rounded-full bg-surface text-5xl"
        animate={{ rotate: [0, -6, 6, 0] }}
        transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2 }}
      >
        {emoji}
      </motion.div>
      <h2 className="text-xl font-bold">{title}</h2>
      {text && <p className="mt-2 max-w-sm text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </motion.div>
  );
}

const toneClasses: Record<StatusTone, string> = {
  neutral: "bg-gray-100 text-gray-600",
  info: "bg-sky-50 text-sky-700",
  warning: "bg-amber-50 text-amber-700",
  success: "bg-brand-50 text-brand-700",
  danger: "bg-red-50 text-red-600",
};

const dotClasses: Record<StatusTone, string> = {
  neutral: "bg-gray-400",
  info: "bg-sky-500",
  warning: "bg-amber-500",
  success: "bg-brand-500",
  danger: "bg-red-500",
};

export function Badge({ tone = "neutral", children, className }: { tone?: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold", toneClasses[tone], className)}>
      <span className={cn("size-1.5 rounded-full", dotClasses[tone])} />
      {children}
    </span>
  );
}

/** The business sees three statuses (pending, approved, supplied); `detailed` shows the bot status (admin). */
export function StatusBadge({ status, detailed, className }: { status: string; detailed?: boolean; className?: string }) {
  const meta = detailed ? supplierOrderStatusMeta(status) : ownerStatusMeta(status);
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
