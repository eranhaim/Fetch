import {
  CLOSED_STATUSES,
  formatDateTime,
  formatDeliveryLong,
  formatILS,
  formatQty,
  formatVatRate,
  unitMeta,
  whatsappLink,
  type Order,
  type SupplierOrder,
  type SupplierOrderStatus,
} from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { CopyIcon, ReorderIcon, SuccessIcon, WarningIcon, WhatsAppIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { EmptyState, Skeleton, StatusBadge } from "../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { ProductImage, SupplierLogo } from "../components/Visuals.tsx";
import { errorMessage } from "../lib/api.ts";
import { useCart } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { mergeItems, reorderToCart } from "../lib/orders.ts";
import { useCatalog, useOrder, useUpdateSupplierOrderStatus } from "../lib/queries.ts";

const MANUAL_STATUSES: { id: SupplierOrderStatus; label: string }[] = [
  { id: "confirmed", label: "הספק אישר" },
  { id: "supplied", label: "סופק" },
  { id: "cancelled", label: "בוטל" },
];

export function OrderPage() {
  const { orderId } = useParams();
  const [params] = useSearchParams();
  const { data: order, isPending, error } = useOrder(orderId);
  const { data: catalog } = useCatalog();
  const replace = useCart((s) => s.replace);
  const navigate = useNavigate();
  const isNew = params.get("new") === "1";

  if (isPending) {
    return (
      <div className={cn(container, "space-y-4 pt-8")}>
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  if (error || !order) return <EmptyState emoji="🧾" title="ההזמנה לא נמצאה" text={error?.message} />;

  const pending = order.supplierOrders.filter((so) => so.status === "pending_send" || so.status === "failed");

  const reorder = () => {
    const result = reorderToCart(order, catalog);
    replace(mergeItems(useCart.getState().items, result.items));
    toast.success(`${result.added} מוצרים נוספו לסל, במחירים של היום`, {
      description: result.priceChanges > 0 ? `המחיר של ${result.priceChanges} מוצרים השתנה מאז ההזמנה.` : undefined,
    });
    navigate("/cart");
  };

  return (
    <Page>
      <PageHeader
        title={`הזמנה #${order.number}`}
        subtitle={`${formatDateTime(order.createdAt)} · ${formatILS(order.total)} כולל מע״מ`}
        back="/orders"
        actions={
          <Button variant="secondary" size="sm" onClick={reorder}>
            <ReorderIcon className="size-4" /> הזמנה חוזרת
          </Button>
        }
      />
      <div className={cn(container, "space-y-4 pt-3")}>
        <AnimatePresence>
          {isNew && (
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-6 text-white"
            >
              <Confetti />
              <div className="relative flex items-start gap-4">
                <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.2, type: "spring" }}>
                  <SuccessIcon className="size-12" />
                </motion.span>
                <div>
                  <h2 className="text-2xl font-extrabold">ההזמנה נוצרה!</h2>
                  <p className="mt-1 text-white/90">
                    ההזמנה פוצלה ל-{order.supplierOrders.length} ספקים.{" "}
                    {pending.length > 0 ? "עכשיו לחצו \"שליחה בוואטסאפ\" ליד כל ספק." : "כל ההזמנות נשלחו."}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {order.supplierOrders.map((so, i) => (
          <motion.div key={so.supplierId} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}>
            <SupplierOrderCard order={order} supplierOrder={so} />
          </motion.div>
        ))}

        <section className="grid gap-4 rounded-3xl bg-surface p-5 md:grid-cols-2">
          <div className="space-y-1 text-[15px]">
            <p>
              <span className="text-muted">כתובת אספקה:</span> {order.deliveryAddress}
            </p>
            {order.generalNotes && (
              <p>
                <span className="text-muted">הערות:</span> {order.generalNotes}
              </p>
            )}
          </div>
          <div className="space-y-1 text-[15px] md:text-end">
            <p className="tabular">
              <span className="text-muted">לפני מע״מ:</span> {formatILS(order.net)} · <span className="text-muted">מע״מ {formatVatRate(order.vatRate)}:</span> {formatILS(order.vat)}
            </p>
            <p className="text-xl font-bold tabular">סה״כ {formatILS(order.total)}</p>
          </div>
        </section>
      </div>
    </Page>
  );
}

function SupplierOrderCard({ order, supplierOrder: so }: { order: Order; supplierOrder: SupplierOrder }) {
  const [showMessage, setShowMessage] = useState(false);
  const update = useUpdateSupplierOrderStatus();
  const closed = CLOSED_STATUSES.includes(so.status);

  const setStatus = (status: SupplierOrderStatus) =>
    update.mutate({ orderId: order.id, supplierId: so.supplierId, status }, { onError: (error) => toast.error(errorMessage(error)) });

  const send = () => {
    // Opens the owner's own WhatsApp with the message ready. The automatic sender replaces this later.
    window.open(whatsappLink(so.whatsappPhone, so.messageText), "_blank", "noopener");
    if (so.status === "pending_send" || so.status === "failed") setStatus("sent");
  };

  const copy = async () => {
    await navigator.clipboard.writeText(so.messageText);
    toast.success("ההודעה הועתקה");
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-line">
      <div className="flex flex-wrap items-center gap-3 p-4 md:p-5">
        <SupplierLogo supplier={{ name: so.supplierName, category: so.supplierCategory, logoUrl: so.supplierLogoUrl }} size={48} />
        <div className="min-w-0 flex-1">
          <Link to={`/suppliers/${so.supplierId}`} className="text-lg font-bold hover:underline">
            {so.supplierName}
          </Link>
          <p className="text-sm text-muted">
            {so.requestedDeliveryDate ? `אספקה מבוקשת: ${formatDeliveryLong(so.requestedDeliveryDate)}` : "ללא מועד מבוקש"}
          </p>
        </div>
        <StatusBadge status={so.status} />
      </div>

      <ul className="divide-y divide-line border-t border-line px-4 md:px-5">
        {so.items.map((item) => (
          <li key={item.productId} className="flex items-center gap-3 py-2.5">
            <div className="size-11 shrink-0 overflow-hidden rounded-lg bg-surface">
              <ProductImage product={item} category={so.supplierCategory} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{item.name}</div>
              <div className="text-[13px] text-muted tabular">
                {formatQty(item.quantity)} × {formatILS(item.unitPrice)} ל{unitMeta(item.unit).label}
              </div>
            </div>
            <div className="font-semibold tabular">{formatILS(item.lineTotal)}</div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/60 px-4 py-3 text-sm md:px-5">
        <span className="text-muted tabular">
          {so.deliveryFee > 0 && `משלוח ${formatILS(so.deliveryFee)} · `}לפני מע״מ {formatILS(so.net)} · מע״מ {formatILS(so.vat)}
        </span>
        <span className="text-base font-bold tabular">{formatILS(so.total)}</span>
      </div>

      {!so.whatsappPhone && (
        <div className="flex items-center gap-2 bg-amber-50 px-4 py-3 text-sm text-amber-900 md:px-5">
          <WarningIcon className="size-4 shrink-0" />
          לספק אין מספר וואטסאפ.{" "}
          <Link to={`/manage/suppliers/${so.supplierId}`} className="font-semibold underline">
            הוספת מספר
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line p-4 md:px-5">
        {!closed && (
          <Button variant="whatsapp" onClick={send} disabled={!so.whatsappPhone}>
            <WhatsAppIcon className="size-5" />
            {so.status === "pending_send" || so.status === "failed" ? "שליחה בוואטסאפ" : "שליחה שוב"}
          </Button>
        )}
        <Button variant="ghost" onClick={() => setShowMessage((v) => !v)}>
          {showMessage ? "הסתרת ההודעה" : "הצגת ההודעה"}
        </Button>
        {!closed && (
          <div className="ms-auto flex flex-wrap gap-1.5">
            {MANUAL_STATUSES.filter((s) => s.id !== so.status).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={update.isPending}
                onClick={() => (s.id !== "cancelled" || confirm("לבטל את ההזמנה מהספק הזה?")) && setStatus(s.id)}
                className={cn(
                  "h-9 rounded-full border px-3.5 text-sm font-medium transition active:scale-95 disabled:opacity-50",
                  s.id === "cancelled" ? "border-red-200 text-red-600 hover:bg-red-50" : "border-line hover:bg-surface",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showMessage && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="relative m-4 mt-0 rounded-2xl rounded-ss-sm bg-[#DCF8C6] p-4 md:mx-5">
              <button type="button" onClick={copy} aria-label="העתקת ההודעה" className="absolute end-3 top-3 grid size-9 place-items-center rounded-full bg-white/70 transition hover:bg-white">
                <CopyIcon className="size-4" />
              </button>
              <pre className="whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-ink">{so.messageText}</pre>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

const CONFETTI = ["🎉", "📦", "✨", "🥐", "🥛", "✅"];

function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <motion.span
          key={i}
          className="absolute text-xl"
          style={{ insetInlineStart: `${(i * 37) % 100}%`, top: -20 }}
          initial={{ y: -20, opacity: 0, rotate: 0 }}
          animate={{ y: 220, opacity: [0, 1, 1, 0], rotate: (i % 2 ? 1 : -1) * 220 }}
          transition={{ duration: 2.2 + (i % 4) * 0.3, delay: (i % 7) * 0.12, ease: "easeIn" }}
        >
          {CONFETTI[i % CONFETTI.length]}
        </motion.span>
      ))}
    </div>
  );
}
