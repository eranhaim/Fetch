import { motion } from "motion/react";
import type { ReactNode } from "react";
import { BRAND } from "../lib/brand.ts";
import { LogoMark, WhatsAppIcon } from "./icons.tsx";

const FLOATING = [
  { emoji: "🥛", name: "חלב 3%", price: "72 ₪", top: "12%", start: "8%", delay: 0 },
  { emoji: "🥐", name: "קרואסון חמאה", price: "5.50 ₪", top: "30%", start: "58%", delay: 0.6 },
  { emoji: "☕", name: "פולי קפה", price: "95 ₪", top: "56%", start: "12%", delay: 1.2 },
  { emoji: "🍅", name: "עגבניות", price: "7.90 ₪", top: "74%", start: "60%", delay: 1.8 },
];

function FloatingCard({ emoji, name, price, top, start, delay }: (typeof FLOATING)[number]) {
  return (
    <motion.div
      className="absolute flex items-center gap-3 rounded-2xl bg-white/95 p-2.5 pe-4 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.35)]"
      style={{ top, insetInlineStart: start }}
      initial={{ opacity: 0, y: 30, scale: 0.9 }}
      animate={{ opacity: 1, y: [0, -14, 0], scale: 1 }}
      transition={{ opacity: { delay, duration: 0.5 }, scale: { delay, duration: 0.5 }, y: { delay, duration: 5, repeat: Infinity, ease: "easeInOut" } }}
    >
      <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-2xl">{emoji}</span>
      <span>
        <span className="block text-sm font-semibold text-ink">{name}</span>
        <span className="block text-sm font-bold text-brand-600">{price}</span>
      </span>
      <span className="ms-2 grid size-8 place-items-center rounded-full bg-brand-500 text-lg font-bold text-white">+</span>
    </motion.div>
  );
}

function BrandPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 lg:block">
      <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(#fff 1.5px, transparent 1.5px)", backgroundSize: "26px 26px" }} />
      <motion.div
        className="absolute -end-32 -top-32 size-[28rem] rounded-full bg-white/10 blur-3xl"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ duration: 8, repeat: Infinity }}
      />
      <div className="relative flex h-full flex-col p-12 text-white">
        <div className="flex items-center gap-3">
          <LogoMark className="size-11 drop-shadow-lg" />
          <span className="text-2xl font-extrabold">{BRAND.name}</span>
        </div>

        <div className="relative my-10 flex-1">
          {FLOATING.map((card) => (
            <FloatingCard key={card.name} {...card} />
          ))}
          <motion.div
            className="absolute bottom-[4%] start-[22%] w-72 rounded-2xl rounded-ss-sm bg-[#DCF8C6] p-3.5 text-[13px] leading-relaxed text-ink shadow-[0_20px_40px_-12px_rgba(0,0,0,0.35)]"
            initial={{ opacity: 0, scale: 0.6, rotate: -4 }}
            animate={{ opacity: 1, scale: 1, rotate: -2 }}
            transition={{ delay: 2.4, type: "spring", stiffness: 200, damping: 14 }}
          >
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-whatsapp-dark">
              <WhatsAppIcon className="size-4" /> נשלח לספק
            </div>
            📦 <b>הזמנה חדשה – קפה בשדרה</b>
            <br />
            חלב 3% – ארגז × 3 · 216 ₪
            <br />
            שמנת מתוקה × 5 · 70 ₪
            <div className="mt-1 text-end text-[11px] text-ink/50">09:41 ✓✓</div>
          </motion.div>
        </div>

        <div className="space-y-1">
          {BRAND.pitch.map((line, i) => (
            <motion.p
              key={line}
              className="text-4xl font-extrabold leading-tight"
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + i * 0.15 }}
            >
              {line}
            </motion.p>
          ))}
          <p className="pt-3 text-lg text-white/85">פחות טלפונים. פחות הודעות. יותר זמן לנהל את העסק.</p>
        </div>
      </div>
    </div>
  );
}

export function AuthLayout({ title, subtitle, children, wide }: { title: string; subtitle: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col">
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-400 to-brand-600 px-6 pb-14 pt-10 text-white lg:hidden">
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(#fff 1.5px, transparent 1.5px)", backgroundSize: "22px 22px" }} />
          <div className="relative flex items-center gap-2.5">
            <LogoMark className="size-10" />
            <span className="text-2xl font-extrabold">{BRAND.name}</span>
          </div>
          <p className="relative mt-6 text-[28px] font-extrabold leading-tight">{BRAND.tagline}</p>
          <div className="pointer-events-none absolute -bottom-2 end-4 flex gap-1 text-5xl">
            {["🥛", "🥐", "☕"].map((e, i) => (
              <motion.span key={e} animate={{ y: [0, -8, 0] }} transition={{ duration: 3, delay: i * 0.4, repeat: Infinity }}>
                {e}
              </motion.span>
            ))}
          </div>
        </div>

        <div className="-mt-6 flex flex-1 items-start justify-center rounded-t-[28px] bg-white px-5 py-8 lg:mt-0 lg:items-center lg:rounded-none lg:px-10">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className={wide ? "w-full max-w-xl" : "w-full max-w-sm"}
          >
            <h1 className="text-3xl font-extrabold">{title}</h1>
            <p className="mt-2 text-muted">{subtitle}</p>
            <div className="mt-8">{children}</div>
          </motion.div>
        </div>
      </div>
      <BrandPanel />
    </div>
  );
}
