import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn.ts";
import { useIsDesktop, useScrollLock } from "../../lib/hooks.ts";
import { CloseIcon } from "../icons.tsx";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name of the dialog. */
  label: string;
  children: ReactNode;
  className?: string;
  /** Hide the floating close button (when the content has its own). */
  hideClose?: boolean;
}

/** A bottom sheet on phones and a centered dialog on desktop. */
export function Sheet({ open, onClose, label, children, className, hideClose }: SheetProps) {
  const isDesktop = useIsDesktop();
  const dragControls = useDragControls();
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
          <motion.div
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={cn(
              "relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain bg-white shadow-pop",
              "rounded-t-[28px] md:max-w-lg md:rounded-[28px]",
              className,
            )}
            initial={isDesktop ? { opacity: 0, scale: 0.96, y: 16 } : { y: "100%" }}
            animate={isDesktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={isDesktop ? { opacity: 0, scale: 0.96, y: 16 } : { y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 340 }}
            drag={isDesktop ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_event, info) => {
              if (info.offset.y > 120 || info.velocity.y > 600) onClose();
            }}
          >
            {!isDesktop && (
              <div
                className="sticky top-0 z-20 flex h-6 cursor-grab touch-none justify-center pt-2.5"
                onPointerDown={(event) => dragControls.start(event)}
              >
                <div className="h-1.5 w-11 rounded-full bg-gray-300" />
              </div>
            )}
            {!hideClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="סגירה"
                className="absolute end-4 top-4 z-20 grid size-10 place-items-center rounded-full bg-white/90 shadow-md backdrop-blur transition hover:bg-white active:scale-90"
              >
                <CloseIcon className="size-5" />
              </button>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
