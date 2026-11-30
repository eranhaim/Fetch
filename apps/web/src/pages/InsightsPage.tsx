import { formatILS, type TrendPoint } from "@fetch/shared";
import { motion } from "motion/react";
import { useState } from "react";
import { TrendDownIcon, TrendUpIcon } from "../components/icons.tsx";
import { Chip } from "../components/ui/Form.tsx";
import { Skeleton } from "../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { cn } from "../lib/cn.ts";
import { useTrend } from "../lib/queries-extra.ts";

const RANGES = [
  { months: 1, label: "חודש" },
  { months: 3, label: "3 חודשים" },
  { months: 6, label: "חצי שנה" },
  { months: 12, label: "שנה" },
];

/** Change against the previous period: up = more spending (shown in amber, not "good"). */
function Change({ now, before, className }: { now: number; before: number; className?: string }) {
  if (before <= 0) return <span className={cn("text-xs text-muted", className)}>אין נתון להשוואה</span>;
  const diff = (now - before) / before;
  const up = diff > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold", up ? "text-amber-700" : "text-brand-700", className)}>
      {up ? <TrendUpIcon className="size-3.5" /> : <TrendDownIcon className="size-3.5" />}
      {Math.abs(Math.round(diff * 100))}% {up ? "יותר" : "פחות"} מהתקופה הקודמת
    </span>
  );
}

/** Spending trend (partners' request): month, 3 months, half a year, a year. */
export function InsightsPage() {
  const [months, setMonths] = useState(3);
  const { data, isPending } = useTrend(months);

  return (
    <Page>
      <PageHeader title="מעקב הוצאות" subtitle="לאן הולך הכסף, ואיך זה משתנה בין חודשים" />
      <div className={cn(container, "space-y-5 pt-2")}>
        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <Chip key={r.months} selected={months === r.months} onClick={() => setMonths(r.months)}>
              {r.label}
            </Chip>
          ))}
        </div>

        {isPending || !data ? (
          <Skeleton className="h-96 rounded-3xl" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="סה״כ הוצאות (כולל מע״מ)" value={formatILS(data.total)}>
                <Change now={data.total} before={data.previousTotal} />
              </Tile>
              <Tile label="הזמנות" value={String(data.orders)} />
              <Tile label="ממוצע להזמנה" value={data.orders ? formatILS(Math.round(data.total / data.orders)) : "—"} />
              <Tile label={months === 1 ? "ממוצע ליום" : "ממוצע לחודש"} value={formatILS(Math.round(data.total / Math.max(1, data.points.length)))} />
            </div>

            <section className="rounded-3xl border border-line p-4 md:p-6">
              <h2 className="text-lg font-bold">{months === 1 ? "הוצאות לפי יום" : "הוצאות לפי חודש"}</h2>
              <p className="text-sm text-muted">כולל מע״מ, לפי הזמנות (לא כולל הזמנות שבוטלו)</p>
              <BarChart points={data.points} />
            </section>

            <section className="overflow-hidden rounded-3xl border border-line">
              <h2 className="border-b border-line px-5 py-3 text-lg font-bold">לפי ספק</h2>
              {data.suppliers.length === 0 && <p className="p-5 text-muted">אין הזמנות בתקופה הזו.</p>}
              <ul className="divide-y divide-line">
                {data.suppliers.map((s, i) => {
                  const share = data.total ? s.total / data.total : 0;
                  return (
                    <li key={s.supplierId} className="px-5 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{s.name}</span>
                        <span className="font-bold tabular">{formatILS(s.total)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
                          <motion.div className="h-full rounded-full bg-brand-500" initial={{ width: 0 }} animate={{ width: `${share * 100}%` }} transition={{ delay: 0.1 + i * 0.05, duration: 0.6 }} />
                        </div>
                        <span className="w-10 text-end text-xs text-muted tabular">{Math.round(share * 100)}%</span>
                      </div>
                      <Change now={s.total} before={s.previousTotal} className="mt-1" />
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </div>
    </Page>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-2xl font-extrabold tabular">{value}</div>
      {children}
    </div>
  );
}

/** One series: thin bars with rounded tops, recessive grid, tooltip per bar (no legend needed). */
function BarChart({ points }: { points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.total));
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t));
  const labelEvery = points.length > 12 ? 5 : 1;
  return (
    <div className="mt-5">
      <div className="relative h-56">
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${(t / max) * 100}%` }}>
            <span className="w-14 shrink-0 text-[11px] text-muted tabular">{formatILS(t)}</span>
            <div className="h-px flex-1 bg-line" />
          </div>
        ))}
        <div className="absolute inset-y-0 end-0 start-16 flex items-end gap-[2px]">
          {points.map((p, i) => (
            <div
              key={p.key}
              className="relative flex h-full flex-1 items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover(hover === i ? null : i)}
            >
              <motion.div
                className={cn("w-full max-w-10 rounded-t-[4px]", hover === i ? "bg-brand-600" : "bg-brand-400")}
                initial={{ height: 0 }}
                animate={{ height: `${(p.total / max) * 100}%` }}
                transition={{ delay: i * 0.015, duration: 0.5, ease: "easeOut" }}
                style={{ minHeight: p.total > 0 ? 2 : 0 }}
              />
              {hover === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-xs text-white shadow-pop">
                  <div className="font-semibold">{p.label}</div>
                  <div className="tabular">{formatILS(p.total)}</div>
                  <div className="text-white/70">{p.orders} הזמנות</div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="ms-16 mt-2 flex gap-[2px]">
        {points.map((p, i) => (
          <span key={p.key} className="flex-1 text-center text-[11px] text-muted">
            {i % labelEvery === 0 || i === points.length - 1 ? p.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
