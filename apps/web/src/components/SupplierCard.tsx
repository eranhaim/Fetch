import { formatDeliveryShort, formatILS, nextDeliveryDate, supplierCategoryMeta, type Supplier } from "@fetch/shared";
import { motion } from "motion/react";
import { Link } from "react-router";
import { CartIcon, ClockIcon, TruckIcon, WarningIcon } from "./icons.tsx";
import { SupplierCover, SupplierLogo } from "./Visuals.tsx";

export function Dot() {
  return <span className="text-gray-300">•</span>;
}

export function SupplierCard({ supplier, cartCount = 0, index = 0, photos }: { supplier: Supplier; cartCount?: number; index?: number; photos?: string[] }) {
  const meta = supplierCategoryMeta(supplier.category);
  const next = nextDeliveryDate(supplier.deliveryDays, supplier.orderCutoffTime);
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.3 }}>
      <Link to={`/suppliers/${supplier.id}`} className="group block rounded-[22px] outline-offset-4">
        <div className="relative aspect-[16/9] overflow-hidden rounded-[22px] bg-surface shadow-card">
          <div className="size-full transition duration-500 ease-out group-hover:scale-[1.04]">
            <SupplierCover supplier={supplier} photos={photos} />
          </div>
          {next && (
            <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[13px] font-semibold shadow-sm backdrop-blur">
              <TruckIcon className="size-4 text-brand-600" />
              אספקה {formatDeliveryShort(next)}
            </span>
          )}
          {cartCount > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="absolute end-3 top-3 inline-flex items-center gap-1 rounded-full bg-brand-500 px-2.5 py-1 text-xs font-bold text-white shadow-float"
            >
              <CartIcon className="size-3.5" />
              {cartCount}
            </motion.span>
          )}
          {!supplier.whatsappPhone && (
            <span className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
              <WarningIcon className="size-3.5" />
              חסר מספר וואטסאפ
            </span>
          )}
        </div>
        <div className="mt-3 flex items-center gap-3 px-0.5">
          <SupplierLogo supplier={supplier} size={44} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-semibold">{supplier.name}</h3>
            <p className="flex items-center gap-1.5 truncate text-[13px] text-muted">
              <span>{meta.label}</span>
              {supplier.minOrder > 0 && (
                <>
                  <Dot />
                  <span>מינימום {formatILS(supplier.minOrder)}</span>
                </>
              )}
              {supplier.orderCutoffTime && (
                <>
                  <Dot />
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon className="size-3.5" />
                    עד {supplier.orderCutoffTime}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
