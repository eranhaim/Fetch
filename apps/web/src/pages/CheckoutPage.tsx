import { addDays, formatILS, israelNow, nextDeliveryDate, WEEKDAYS, weekdayOf } from "@fetch/shared";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { toast } from "sonner";
import { MinimumWarning, TotalsBox } from "../components/CartParts.tsx";
import { CalendarIcon, MapPinIcon, WarningIcon, WhatsAppIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Field, Input, Textarea } from "../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { errorMessage, newIdempotencyKey } from "../lib/api.ts";
import { useCart, useCartSummary, type CartGroup } from "../lib/cart.ts";
import { cn } from "../lib/cn.ts";
import { useCatalog, useCreateOrder, useMe } from "../lib/queries.ts";
import { FullScreenLoader } from "../components/ui/Feedback.tsx";

interface SupplierChoice {
  date: string;
  notes: string;
}

function defaultDate(supplier: CartGroup["supplier"]): string {
  return nextDeliveryDate(supplier.deliveryDays, supplier.orderCutoffTime) ?? addDays(israelNow().iso, 1);
}

/** Confirm the order: address, delivery date and notes per supplier, then one tap (spec section 10). */
export function CheckoutPage() {
  const { data: me } = useMe();
  const cart = useCartSummary();
  const clear = useCart((s) => s.clear);
  const createOrder = useCreateOrder();
  const navigate = useNavigate();
  // One key per checkout visit: a double tap or a retry never makes two orders.
  const idempotencyKey = useRef(newIdempotencyKey());
  const [address, setAddress] = useState(me?.account.deliveryAddress ?? "");
  const [generalNotes, setGeneralNotes] = useState("");
  const [choices, setChoices] = useState<Record<string, SupplierChoice>>({});
  const { isPending: catalogPending } = useCatalog();

  if (catalogPending) return <FullScreenLoader />;
  if (cart.itemCount === 0 && !createOrder.isSuccess) return <Navigate to="/cart" replace />;
  const vatRate = me?.account.vatRate ?? 0.18;
  const missingPhone = cart.groups.filter((g) => !g.supplier.whatsappPhone);

  const setChoice = (supplierId: string, patch: Partial<SupplierChoice>) =>
    setChoices((c) => ({ ...c, [supplierId]: { ...(c[supplierId] ?? { date: "", notes: "" }), ...patch } }));

  const submit = () => {
    createOrder.mutate(
      {
        idempotencyKey: idempotencyKey.current,
        deliveryAddress: address,
        generalNotes,
        items: cart.groups.flatMap((g) => g.lines.map((l) => ({ productId: l.product.id, quantity: l.quantity }))),
        suppliers: cart.groups.map((g) => ({
          supplierId: g.supplier.id,
          requestedDeliveryDate: choices[g.supplier.id]?.date || defaultDate(g.supplier),
          notes: choices[g.supplier.id]?.notes ?? "",
        })),
      },
      {
        onSuccess: ({ order }) => {
          clear();
          navigate(`/orders/${order.id}?new=1`, { replace: true });
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <Page>
      <PageHeader title="אישור ההזמנה" subtitle="בדקו, בחרו מועדי אספקה ושלחו לכל הספקים בלחיצה אחת" back="/cart" />
      <div className={cn(container, "grid grid-cols-1 gap-6 pt-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start")}>
        <div className="space-y-4">
          <section className="rounded-3xl border border-line p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
              <MapPinIcon className="size-5 text-brand-600" /> כתובת אספקה
            </h2>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} aria-label="כתובת אספקה" />
          </section>

          {cart.groups.map((group, i) => (
            <motion.div key={group.supplier.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <SupplierCheckout group={group} choice={choices[group.supplier.id] ?? { date: "", notes: "" }} onChange={(patch) => setChoice(group.supplier.id, patch)} />
            </motion.div>
          ))}

          <section className="rounded-3xl border border-line p-5">
            <Field label="הערות כלליות לכל הספקים">
              {(id) => <Textarea id={id} value={generalNotes} onChange={(e) => setGeneralNotes(e.target.value)} placeholder="לדוגמה: נא להשאיר את הסחורה בכניסה האחורית" />}
            </Field>
          </section>
        </div>

        <aside className="space-y-4 rounded-3xl bg-surface p-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-bold">סיכום ההזמנה</h2>
          <TotalsBox totals={cart.totals} vatRate={vatRate} itemCount={cart.itemCount} />
          <div className="flex gap-2.5 rounded-2xl bg-white p-3.5 text-sm text-ink/80">
            <WhatsAppIcon className="mt-0.5 size-5 shrink-0 text-whatsapp" />
            <span>ההזמנה תתפצל לפי ספקים. כל ספק יקבל הודעת וואטסאפ עם המוצרים שלו בלבד.</span>
          </div>
          {missingPhone.length > 0 && (
            <div className="flex gap-2 rounded-2xl bg-amber-50 p-3.5 text-sm text-amber-900">
              <WarningIcon className="mt-0.5 size-4 shrink-0" />
              <span>
                אין מספר וואטסאפ ל: {missingPhone.map((g) => g.supplier.name).join(", ")}. אפשר להזמין ולהוסיף מספר אחר כך.
              </span>
            </div>
          )}
          <Button size="lg" className="w-full justify-between" loading={createOrder.isPending} disabled={address.trim().length < 2} onClick={submit}>
            <span>בצע הזמנה</span>
            <span className="tabular">{formatILS(cart.totals.total)}</span>
          </Button>
        </aside>
      </div>
    </Page>
  );
}

function SupplierCheckout({ group, choice, onChange }: { group: CartGroup; choice: SupplierChoice; onChange: (patch: Partial<SupplierChoice>) => void }) {
  const [showNotes, setShowNotes] = useState(false);
  const today = israelNow().iso;
  const days = Array.from({ length: 8 }, (_, i) => addDays(today, i + 1));
  const deliveryDays = group.supplier.deliveryDays;
  const selectedDate = choice.date || defaultDate(group.supplier);

  return (
    <section className="rounded-3xl border border-line p-5">
      <div className="flex items-center gap-3">
        <SupplierLogo supplier={group.supplier} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">{group.supplier.name}</h2>
          <p className="text-sm text-muted tabular">
            {group.lines.length} מוצרים · {formatILS(group.totals.total)} כולל מע״מ
          </p>
        </div>
        <Link to="/cart" className="text-sm font-semibold text-brand-600 hover:underline">
          עריכה
        </Link>
      </div>

      <div className="mt-3">
        <MinimumWarning group={group} />
      </div>

      <p className="mb-2 mt-4 flex items-center gap-1.5 text-sm font-medium text-ink/80">
        <CalendarIcon className="size-4" /> מועד אספקה מבוקש
      </p>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {days.map((iso) => {
          const weekday = weekdayOf(iso);
          const isDeliveryDay = deliveryDays.length === 0 || deliveryDays.includes(weekday);
          const selected = selectedDate === iso;
          const [, m, d] = iso.split("-");
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onChange({ date: iso })}
              aria-pressed={selected}
              className={cn(
                "relative flex w-16 shrink-0 flex-col items-center rounded-2xl border py-2.5 transition active:scale-95",
                selected ? "border-brand-500 bg-brand-500 text-white shadow-float" : isDeliveryDay ? "border-line bg-white hover:border-brand-300" : "border-transparent bg-surface text-ink/40",
              )}
            >
              <span className="text-xs">{iso === addDays(today, 1) ? "מחר" : `יום ${WEEKDAYS[weekday]!.short}`}</span>
              <span className="text-lg font-bold tabular">{d}</span>
              <span className="text-[11px] opacity-70 tabular">{m}</span>
              {isDeliveryDay && !selected && deliveryDays.length > 0 && <span className="absolute top-1.5 end-1.5 size-1.5 rounded-full bg-brand-500" />}
            </button>
          );
        })}
      </div>
      {deliveryDays.length > 0 && <p className="mt-1.5 text-xs text-muted">נקודה ירוקה = יום אספקה של הספק</p>}

      {group.supplier.orderNotes && <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-sm text-ink/75">הערה קבועה: {group.supplier.orderNotes}</p>}

      {showNotes || choice.notes ? (
        <Textarea className="mt-3 min-h-20" value={choice.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder={`הערה ל${group.supplier.name}`} aria-label={`הערה ל${group.supplier.name}`} autoFocus={showNotes} />
      ) : (
        <button type="button" onClick={() => setShowNotes(true)} className="mt-3 text-sm font-semibold text-brand-600 hover:underline">
          + הוספת הערה לספק
        </button>
      )}
    </section>
  );
}
