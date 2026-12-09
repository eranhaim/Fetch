import { formatDateTime, formatILS, ownerStatus, type Order, type OwnerStatus } from "@fetch/shared";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ForwardIcon } from "../components/icons.tsx";
import { LinkButton } from "../components/ui/Button.tsx";
import { Chip, Select } from "../components/ui/Form.tsx";
import { EmptyState, Skeleton, StatusBadge } from "../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { SupplierLogo } from "../components/Visuals.tsx";
import { cn } from "../lib/cn.ts";
import { orderStatusSummary } from "../lib/orders.ts";
import { useOrders } from "../lib/queries.ts";

const FILTERS: { id: string; label: string; match: (s: OwnerStatus) => boolean }[] = [
  { id: "all", label: "הכל", match: () => true },
  { id: "pending", label: "ממתינות לאישור", match: (s) => s === "pending" || s === "failed" },
  { id: "confirmed", label: "אושרו", match: (s) => s === "confirmed" },
  { id: "supplied", label: "סופקו", match: (s) => s === "supplied" },
  { id: "cancelled", label: "בוטלו", match: (s) => s === "cancelled" },
];

/** Order history with filters (spec section 13). */
export function OrdersPage() {
  const { data: orders, isPending } = useOrders();
  const [filter, setFilter] = useState("all");
  const [supplierId, setSupplierId] = useState("");

  const suppliers = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders ?? []) for (const so of o.supplierOrders) map.set(so.supplierId, so.supplierName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "he"));
  }, [orders]);

  const match = FILTERS.find((f) => f.id === filter)!.match;
  // With a supplier selected, only that supplier's part counts (status, amount).
  const visible = (orders ?? []).filter((o) => {
    if (!supplierId) return match(orderStatusSummary(o));
    const part = o.supplierOrders.find((so) => so.supplierId === supplierId);
    return part !== undefined && match(ownerStatus(part.status));
  });

  return (
    <Page>
      <PageHeader title="ההזמנות שלי" subtitle={orders ? `${orders.length} הזמנות` : undefined} />
      <div className={cn(container, "pt-2")}>
        <NoAnswerAlerts orders={orders ?? []} />
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </Chip>
          ))}
          {suppliers.length > 1 && (
            <div className="ms-auto w-full sm:w-56">
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} aria-label="סינון לפי ספק" className="h-10 rounded-full">
                <option value="">כל הספקים</option>
                {suppliers.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <div className="mt-5 space-y-3">
          {isPending &&
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-3xl" />)}
          {supplierId &&
            visible.map((order, i) => <SupplierPartRow key={order.id} order={order} supplierId={supplierId} index={i} />)}
          {!supplierId && visible.map((order, i) => (
            <motion.div key={order.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}>
              <Link to={`/orders/${order.id}`} className="flex items-center gap-4 rounded-3xl border border-line p-4 transition hover:border-gray-300 hover:shadow-card md:p-5">
                <div className="flex -space-x-3 space-x-reverse">
                  {order.supplierOrders.slice(0, 4).map((so) => (
                    <SupplierLogo key={so.supplierId} supplier={{ name: so.supplierName, category: so.supplierCategory, logoUrl: so.supplierLogoUrl }} size={40} className="rounded-full ring-2 ring-white" />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[17px] font-bold">הזמנה #{order.number}</span>
                    <StatusBadge status={orderStatusSummary(order)} />
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted">
                    {formatDateTime(order.createdAt)} · {order.supplierOrders.map((s) => s.supplierName).join(", ")}
                  </p>
                </div>
                <div className="text-end">
                  <div className="text-[17px] font-bold tabular">{formatILS(order.total)}</div>
                  <div className="text-xs text-muted">{order.itemCount} מוצרים</div>
                </div>
                <ForwardIcon className="hidden size-5 text-muted sm:block" />
              </Link>
            </motion.div>
          ))}
          {!isPending && visible.length === 0 && (
            <EmptyState emoji="🧾" title={orders?.length ? "אין הזמנות בסינון הזה" : "עוד אין הזמנות"} text="כל הזמנה שתבצעו תישמר כאן, עם המחירים מאותו יום." action={!orders?.length && <LinkButton to="/">להזמנה ראשונה</LinkButton>} />
          )}
        </div>
      </div>
    </Page>
  );
}

/** One supplier's part of an order (when the list is filtered by supplier). */
function SupplierPartRow({ order, supplierId, index }: { order: Order; supplierId: string; index: number }) {
  const part = order.supplierOrders.find((so) => so.supplierId === supplierId)!;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 10) * 0.03 }}>
      <Link to={`/orders/${order.id}`} className="flex items-center gap-4 rounded-3xl border border-line p-4 transition hover:border-gray-300 hover:shadow-card md:p-5">
        <SupplierLogo supplier={{ name: part.supplierName, category: part.supplierCategory, logoUrl: part.supplierLogoUrl }} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[17px] font-bold">{part.supplierName}</span>
            <StatusBadge status={part.status} />
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">
            הזמנה #{order.number} · {formatDateTime(order.createdAt)} · {part.items.length} מוצרים
          </p>
        </div>
        <div className="text-end text-[17px] font-bold tabular">{formatILS(part.total)}</div>
        <ForwardIcon className="hidden size-5 text-muted sm:block" />
      </Link>
    </motion.div>
  );
}

/** Suppliers who did not answer after the bot's reminder (partners' request: alert the owner). */
function NoAnswerAlerts({ orders }: { orders: Order[] }) {
  const alerts = orders.flatMap((o) =>
    o.supplierOrders.filter((s) => s.alertAt && (s.status === "awaiting_confirmation" || s.status === "cancel_pending")).map((s) => ({ order: o, part: s })),
  );
  if (alerts.length === 0) return null;
  return (
    <div className="mb-4 space-y-2">
      {alerts.map(({ order, part }) => (
        <Link key={`${order.id}-${part.supplierId}`} to={`/orders/${order.id}`} className="flex items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 transition hover:bg-red-100">
          <span className="size-2 shrink-0 rounded-full bg-red-500" />
          <span className="flex-1">
            <b>{part.supplierName}</b> לא ענה על הזמנה #{order.number}
            {part.status === "cancel_pending" ? " (ביטול)" : ""}. כדאי להתקשר.
          </span>
          <ForwardIcon className="size-4" />
        </Link>
      ))}
    </div>
  );
}
