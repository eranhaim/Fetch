import {
  CLOSED_STATUSES,
  formatDateTime,
  formatDeliveryLong,
  formatILS,
  formatQty,
  formatPhone,
  formatVatRate,
  grossPrice,
  roundQty,
  unitMeta,
  whatsappLink,
  type Order,
  type SupplierOrder,
} from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { CheckIcon, EditIcon, InfoIcon, MinusIcon, PlusIcon, ReorderIcon, SuccessIcon, TrashIcon, WarningIcon, WhatsAppIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { EmptyState, Skeleton, StatusBadge } from "../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { ProductImage, SupplierLogo } from "../components/Visuals.tsx";
import { errorMessage } from "../lib/api.ts";
import { useCart } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { mergeItems, reorderToCart } from "../lib/orders.ts";
import { useCatalog, useOrder } from "../lib/queries.ts";
import { useCancelOrder, useChangeOrderItems, useDecideOrder, useRetrySend, useSystemStatus } from "../lib/queries-extra.ts";
import { useMe } from "../lib/queries.ts";

export function OrderPage() {
  const { orderId } = useParams();
  const [params] = useSearchParams();
  const { data: order, isPending, error } = useOrder(orderId);
  const { data: catalog } = useCatalog();
  const replace = useCart((s) => s.replace);
  const cancel = useCancelOrder();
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

  const open = order.supplierOrders.filter((so) => !CLOSED_STATUSES.includes(so.status));

  const reorder = () => {
    const result = reorderToCart(order, catalog);
    replace(mergeItems(useCart.getState().items, result.items));
    toast.success(`${result.added} מוצרים נוספו לסל, במחירים של היום`, {
      description: result.priceChanges > 0 ? `המחיר של ${result.priceChanges} מוצרים השתנה מאז ההזמנה.` : undefined,
    });
    navigate("/cart");
  };

  const cancelAll = () => {
    if (!confirm("לבטל את כל ההזמנה? כל ספק יקבל הודעת ביטול.")) return;
    cancel.mutate({ orderId: order.id }, { onSuccess: () => toast.success("ההזמנה בוטלה"), onError: (e) => toast.error(errorMessage(e)) });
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
                  <h2 className="text-2xl font-extrabold">ההזמנה נקלטה!</h2>
                  <p className="mt-1 text-white/90">
                    ההזמנה פוצלה ל-{order.supplierOrders.length} ספקים. הבוט של Fetch שולח עכשיו לכל ספק הודעת וואטסאפ, והסטטוס יתעדכן כשהספק יאשר.
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <OwnerApproval order={order} />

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
            <p className="text-xl font-bold tabular">סה״כ כולל מע״מ {formatILS(order.total)}</p>
          </div>
        </section>

        {open.length > 1 && (
          <div className="flex justify-center pt-2">
            <Button variant="danger" onClick={cancelAll} loading={cancel.isPending}>
              <TrashIcon className="size-4" /> ביטול כל ההזמנה
            </Button>
          </div>
        )}
      </div>
    </Page>
  );
}

function SupplierOrderCard({ order, supplierOrder: so }: { order: Order; supplierOrder: SupplierOrder }) {
  const [editing, setEditing] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const change = useChangeOrderItems();
  const cancel = useCancelOrder();
  const retry = useRetrySend();
  const { data: system } = useSystemStatus();
  const { data: catalog } = useCatalog();
  // Old orders were saved before the product had a photo: show today's catalog photo.
  const photo = (productId: string, saved: string) => saved || catalog?.products.find((p) => p.id === productId)?.imageUrl || "";
  const closed = CLOSED_STATUSES.includes(so.status);
  const replies = (so.statusHistory ?? []).filter((e) => e.note?.startsWith("הספק:"));
  const chat = so.conversation ?? [];
  const botDown = system && system.whatsapp !== "connected";
  const waiting = so.status === "pending_send" || so.status === "failed";

  const startEdit = () => {
    setQuantities(Object.fromEntries(so.items.map((i) => [i.productId, i.quantity])));
    setEditing(true);
  };

  const saveEdit = () => {
    const items = so.items.filter((i) => quantities[i.productId] !== i.quantity).map((i) => ({ productId: i.productId, quantity: quantities[i.productId] ?? i.quantity }));
    if (items.length === 0) return setEditing(false);
    change.mutate(
      { orderId: order.id, supplierId: so.supplierId, items },
      {
        onSuccess: () => {
          toast.success("ההזמנה עודכנה. הספק יקבל הודעת עדכון.");
          setEditing(false);
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  const cancelPart = () => {
    if (!confirm(`לבטל את ההזמנה מ${so.supplierName}? הספק יקבל הודעת ביטול.`)) return;
    cancel.mutate({ orderId: order.id, supplierId: so.supplierId }, { onSuccess: () => toast.success("ההזמנה מהספק בוטלה"), onError: (e) => toast.error(errorMessage(e)) });
  };

  return (
    <section className={cn("overflow-hidden rounded-3xl border", so.status === "cancelled" ? "border-line opacity-70" : "border-line")}>
      <div className="flex flex-wrap items-center gap-3 p-4 md:p-5">
        <SupplierLogo supplier={{ name: so.supplierName, category: so.supplierCategory, logoUrl: so.supplierLogoUrl }} size={48} />
        <div className="min-w-0 flex-1">
          <Link to={`/suppliers/${so.supplierId}`} className="text-lg font-bold hover:underline">
            {so.supplierName}
          </Link>
          <p className="text-sm text-muted">{so.requestedDeliveryDate ? `אספקה: ${formatDeliveryLong(so.requestedDeliveryDate)}` : "ללא יום אספקה קבוע"}</p>
        </div>
        <StatusBadge status={so.status} />
      </div>

      <ul className="divide-y divide-line border-t border-line px-4 md:px-5">
        {so.items.map((item) => {
          const q = editing ? (quantities[item.productId] ?? item.quantity) : item.quantity;
          const unitGross = grossPrice(item.unitPrice, item.priceIncludesVat, order.vatRate);
          const step = unitMeta(item.unit).decimal ? 0.5 : 1;
          return (
            <li key={item.productId} className={cn("flex items-center gap-3 py-2.5", editing && q === 0 && "opacity-40")}>
              <div className="size-11 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-black/5">
                <ProductImage product={{ imageUrl: photo(item.productId, item.imageUrl) }} />
              </div>
              <div className="min-w-0 flex-1">
                <div className={cn("truncate font-medium", editing && q === 0 && "line-through")}>{item.name}</div>
                <div className="text-[13px] text-muted tabular">
                  {formatQty(item.quantity)} × {formatILS(unitGross)} ל{unitMeta(item.unit).label}
                </div>
              </div>
              {editing ? (
                <div className="flex h-9 items-center rounded-full bg-surface">
                  <button type="button" aria-label="הפחתה" disabled={q <= 0} onClick={() => setQuantities((s) => ({ ...s, [item.productId]: Math.max(0, roundQty(q - step)) }))} className="grid size-9 place-items-center disabled:opacity-30">
                    {q - step <= 0 ? <TrashIcon className="size-4 text-red-500" /> : <MinusIcon className="size-4" />}
                  </button>
                  <span className="min-w-8 text-center font-semibold tabular">{formatQty(q)}</span>
                  <button type="button" aria-label="החזרה" disabled={q >= item.quantity} onClick={() => setQuantities((s) => ({ ...s, [item.productId]: Math.min(item.quantity, roundQty(q + step)) }))} className="grid size-9 place-items-center disabled:opacity-30">
                    <PlusIcon className="size-4" />
                  </button>
                </div>
              ) : (
                <div className="font-semibold tabular">{formatILS(Math.round(unitGross * item.quantity))}</div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/60 px-4 py-3 text-sm md:px-5">
        <span className="text-muted tabular">
          {so.deliveryFee > 0 && `משלוח ${formatILS(so.deliveryFee)} · `}לפני מע״מ {formatILS(so.net)}
        </span>
        <span className="text-base font-bold tabular">{formatILS(so.total)} כולל מע״מ</span>
      </div>

      {so.issueSummary && (
        <div className="flex gap-2 border-t border-line bg-sky-50 px-4 py-3 text-sm text-sky-900 md:px-5">
          <InfoIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            <b>מה הבוט הבין מהספק:</b> {so.issueSummary}
          </span>
        </div>
      )}

      {(chat.length > 0 || replies.length > 0) && (
        <div className="space-y-2 border-t border-line px-4 py-3 md:px-5">
          {(chat.length > 0 ? chat : replies.map((r) => ({ from: "supplier" as const, text: r.note?.replace(/^הספק:\s*/, "") ?? "", at: r.at }))).map((m, i) => (
            <div key={i} className={cn("max-w-md rounded-2xl px-3.5 py-2 text-[14px]", m.from === "supplier" ? "rounded-ss-sm bg-[#DCF8C6]" : "ms-auto rounded-se-sm bg-surface")}>
              <div className="text-xs font-semibold text-ink/60">
                {m.from === "supplier" ? so.supplierName : "הבוט של Fetch"} · {formatDateTime(m.at)}
              </div>
              <div className="whitespace-pre-wrap">{m.text}</div>
            </div>
          ))}
        </div>
      )}

      {so.alertAt && (so.status === "awaiting_confirmation" || so.status === "cancel_pending") && (
        <div className="flex flex-wrap items-center gap-2 bg-red-50 px-4 py-3 text-sm text-red-800 md:px-5">
          <WarningIcon className="size-4 shrink-0" />
          <span className="flex-1">הספק לא ענה גם אחרי תזכורת. כדאי להתקשר אליו.</span>
          {so.whatsappPhone && (
            <a href={`tel:+${so.whatsappPhone}`} className="font-semibold underline">
              {formatPhone(so.whatsappPhone)}
            </a>
          )}
        </div>
      )}

      {so.status === "cancel_pending" && !so.alertAt && (
        <div className="flex items-center gap-2 bg-amber-50 px-4 py-3 text-sm text-amber-900 md:px-5">
          <WarningIcon className="size-4 shrink-0" />
          נשלחה לספק הודעת ביטול. ההזמנה תסומן "בוטלה" כשהספק יענה "קיבלתי".
        </div>
      )}

      {so.status === "failed" && (
        <div className="flex flex-wrap items-center gap-2 bg-red-50 px-4 py-3 text-sm text-red-800 md:px-5">
          <WarningIcon className="size-4 shrink-0" />
          <span className="flex-1">השליחה לספק נכשלה. {!so.whatsappPhone && "לספק אין מספר וואטסאפ – צוות Fetch יוסיף אותו."}</span>
          <Button size="sm" variant="outline" loading={retry.isPending} onClick={() => retry.mutate({ orderId: order.id, supplierId: so.supplierId }, { onError: (e) => toast.error(errorMessage(e)) })}>
            ניסיון נוסף
          </Button>
        </div>
      )}

      {!closed && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4 md:px-5">
          {editing ? (
            <>
              <Button onClick={saveEdit} loading={change.isPending}>
                <CheckIcon className="size-4" /> שמירת השינויים
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                ביטול עריכה
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={startEdit}>
                <EditIcon className="size-4" /> שינוי כמויות / הסרת מוצר
              </Button>
              {botDown && waiting && so.whatsappPhone && (
                <a href={whatsappLink(so.whatsappPhone, so.messageText)} target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-whatsapp-dark hover:bg-surface">
                  <WhatsAppIcon className="size-5" /> שליחה ידנית
                </a>
              )}
              <Button variant="ghost" className="ms-auto text-red-600" onClick={cancelPart} loading={cancel.isPending}>
                <TrashIcon className="size-4" /> ביטול ההזמנה מהספק
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

const CONFETTI = ["🎉", "📦", "✨", "✅"];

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

/** An employee's order: the owner approves it (the bot sends it) or rejects it. */
function OwnerApproval({ order }: { order: Order }) {
  const { data: me } = useMe();
  const decide = useDecideOrder();
  if (order.approval?.status !== "pending") return null;
  const canDecide = me?.user.role !== "member" || Boolean(me?.managedBy);
  const run = (approve: boolean) =>
    decide.mutate(
      { orderId: order.id, approve },
      { onSuccess: () => toast.success(approve ? "אושר! הבוט שולח לספקים." : "ההזמנה לא אושרה"), onError: (e) => toast.error(errorMessage(e)) },
    );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-amber-50 p-5 text-amber-950">
      <WarningIcon className="size-6 shrink-0" />
      <div className="flex-1">
        <div className="font-bold">{order.approval.requestedBy} הכין/ה את ההזמנה</div>
        <div className="text-sm">{canDecide ? "בדקו ואשרו – הבוט ישלח לספקים מיד." : "ממתינה לאישור בעל העסק."}</div>
      </div>
      {canDecide && (
        <div className="flex gap-2">
          <Button onClick={() => run(true)} loading={decide.isPending}>
            <CheckIcon className="size-4" /> אישור ושליחה
          </Button>
          <Button variant="outline" onClick={() => confirm("לא לאשר את ההזמנה?") && run(false)}>
            לא לאשר
          </Button>
        </div>
      )}
    </div>
  );
}
