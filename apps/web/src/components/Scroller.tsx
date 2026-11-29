import { useRef, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { BackIcon, ForwardIcon } from "./icons.tsx";

/** A horizontal row that scrolls with the finger, with arrows on desktop. RTL-aware. */
export function Scroller({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // In RTL, "next" is to the left (negative scrollLeft).
  const scroll = (direction: "next" | "prev") => {
    const el = ref.current;
    if (!el) return;
    const amount = el.clientWidth * 0.8;
    el.scrollBy({ left: direction === "next" ? -amount : amount, behavior: "smooth" });
  };
  const arrow = "absolute top-[38%] z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white shadow-pop transition hover:scale-105 active:scale-95 md:grid opacity-0 group-hover/scroller:opacity-100";
  return (
    <div className="group/scroller relative">
      <div ref={ref} className={cn("no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 md:-mx-6 md:gap-4 md:scroll-px-6 md:px-6", className)}>
        {children}
      </div>
      <button type="button" aria-label="הקודם" onClick={() => scroll("prev")} className={cn(arrow, "-start-3")}>
        <BackIcon className="size-5" />
      </button>
      <button type="button" aria-label="הבא" onClick={() => scroll("next")} className={cn(arrow, "-end-3")}>
        <ForwardIcon className="size-5" />
      </button>
    </div>
  );
}
