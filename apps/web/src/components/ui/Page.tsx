import { motion } from "motion/react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { cn } from "../../lib/cn.ts";
import { BackIcon } from "../icons.tsx";

export const container = "mx-auto w-full max-w-6xl px-4 md:px-6";

/** Fade-in wrapper for every page. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className={className}>
      {children}
    </motion.div>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** true = go back in history; a string = go to that path. */
  back?: boolean | string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, back, actions }: PageHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => {
    if (typeof back === "string") navigate(back);
    else if (location.key === "default") navigate("/");
    else navigate(-1);
  };
  return (
    <div className="sticky top-0 z-30 border-b border-line/60 bg-white/85 backdrop-blur-lg md:static md:border-0 md:bg-transparent md:backdrop-blur-none">
      <div className={cn(container, "flex h-15 items-center gap-2 md:h-auto md:pb-5 md:pt-9")}>
        {back && (
          <button type="button" onClick={goBack} aria-label="חזרה" className="-ms-2 grid size-10 shrink-0 place-items-center rounded-full transition hover:bg-surface active:scale-90">
            <BackIcon className="size-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold md:text-[32px] md:leading-tight">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted md:mt-1 md:text-base">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function SectionTitle({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-3", className)}>
      <h2 className="text-[22px] font-bold leading-tight md:text-2xl">{title}</h2>
      {action}
    </div>
  );
}
