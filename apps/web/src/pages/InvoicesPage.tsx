import { israelNow, type Invoice } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { BackIcon, ForwardIcon, ImagePlusIcon, ReceiptIcon, TrashIcon, UploadIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { EmptyState, Skeleton } from "../components/ui/Feedback.tsx";
import { Chip, Select } from "../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../components/ui/Page.tsx";
import { Sheet } from "../components/ui/Sheet.tsx";
import { ApiError, errorMessage } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useCatalog, useMe } from "../lib/queries.ts";
import { uploadInvoice, useDeleteInvoice, useInvoices, useRecheckInvoice, useUpdateInvoice } from "../lib/queries-extra.ts";
import { useQueryClient } from "@tanstack/react-query";

const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;

/** "החשבוניות שלי" (partners' request): photograph supplier invoices during the month and send them to the accountant. */
export function InvoicesPage() {
  const current = israelNow().iso.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [supplierId, setSupplierId] = useState("");
  const [uploadSupplier, setUploadSupplier] = useState("");
  const [uploading, setUploading] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [open, setOpen] = useState<Invoice | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const { data: invoices, isPending } = useInvoices(month);
  const { data: catalog } = useCatalog();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const suppliers = catalog?.suppliers ?? [];
  const supplierName = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? "ללא ספק";
  const shown = (invoices ?? []).filter((i) => !supplierId || i.supplierId === supplierId);

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    const all = [...list];
    setUploading(all.length);
    let ok = 0;
    for (const file of all) {
      try {
        await uploadInvoice(file, { month, supplierId: uploadSupplier });
        ok += 1;
      } catch (error) {
        toast.error(errorMessage(error));
      }
      setUploading((n) => n - 1);
    }
    if (ok) toast.success(ok === 1 ? "החשבונית נשמרה" : `${ok} חשבוניות נשמרו`);
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
  };

  /** One PDF of the month. On phones: the share menu (Gmail, WhatsApp...). Elsewhere: a download. */
  const sendToAccountant = async () => {
    setSharing(true);
    try {
      const query = new URLSearchParams({ month, ...(supplierId ? { supplierId } : {}) });
      const response = await fetch(`/api/invoices/export?${query}`, { credentials: "same-origin" });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiError(response.status, data?.message ?? "יצירת הקובץ נכשלה");
      }
      const blob = await response.blob();
      const name = `חשבוניות ${monthLabel(month)} - ${me?.account.businessName ?? ""}.pdf`;
      const file = new File([blob], name, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name, text: `החשבוניות של ${me?.account.businessName ?? "העסק"} לחודש ${monthLabel(month)}` }).catch(() => undefined);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        toast.success("הקובץ ירד. צרפו אותו למייל לרואה החשבון.");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSharing(false);
    }
  };

  return (
    <Page>
      <PageHeader title="החשבוניות שלי" subtitle="צלמו חשבוניות במשך החודש, ושלחו לרואה החשבון בלחיצה" />
      <div className={cn(container, "space-y-5 pt-2")}>
        <div className="flex items-center justify-between rounded-2xl bg-surface p-2">
          <Button variant="ghost" size="icon" aria-label="החודש הקודם" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
            <BackIcon className="size-5" />
          </Button>
          <AnimatePresence mode="wait">
            <motion.span key={month} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="text-lg font-bold">
              {monthLabel(month)}
            </motion.span>
          </AnimatePresence>
          <Button variant="ghost" size="icon" aria-label="החודש הבא" disabled={month >= current} onClick={() => setMonth((m) => shiftMonth(m, 1))}>
            <ForwardIcon className="size-5" />
          </Button>
        </div>

        <section className="rounded-3xl border border-line p-4 md:p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink/80">של איזה ספק?</span>
              <Select value={uploadSupplier} onChange={(e) => setUploadSupplier(e.target.value)}>
                <option value="">בחרו ספק (לא חובה)</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </label>
            <Button size="lg" onClick={() => camera.current?.click()} loading={uploading > 0}>
              <ImagePlusIcon className="size-5" /> צילום חשבונית
            </Button>
            <Button size="lg" variant="outline" onClick={() => files.current?.click()} disabled={uploading > 0}>
              <UploadIcon className="size-5" /> העלאת קובץ
            </Button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void upload(e.target.files).finally(() => (e.target.value = ""))} />
          <input ref={files} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => void upload(e.target.files).finally(() => (e.target.value = ""))} />
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <Chip selected={!supplierId} onClick={() => setSupplierId("")}>
            כל הספקים
          </Chip>
          {suppliers
            .filter((s) => invoices?.some((i) => i.supplierId === s.id))
            .map((s) => (
              <Chip key={s.id} selected={supplierId === s.id} onClick={() => setSupplierId(s.id)}>
                {s.name}
              </Chip>
            ))}
          <Button className="ms-auto" variant="dark" onClick={() => void sendToAccountant()} loading={sharing} disabled={shown.length === 0}>
            שליחה לרואה החשבון ({shown.length})
          </Button>
        </div>

        {isPending && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4]" />
            ))}
          </div>
        )}
        {!isPending && shown.length === 0 && <EmptyState emoji="🧾" title="אין חשבוניות בחודש הזה" text="צלמו כל חשבונית שמגיעה עם הסחורה. בסוף החודש שולחים הכל בלחיצה אחת." />}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((invoice, i) => (
            <motion.button
              key={invoice.id}
              type="button"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: Math.min(i, 10) * 0.03 }}
              onClick={() => setOpen(invoice)}
              className="group overflow-hidden rounded-2xl border border-line bg-white text-start transition hover:shadow-card"
            >
              <div className="aspect-[3/4] overflow-hidden bg-surface">
                {invoice.mime === "application/pdf" ? (
                  <div className="grid size-full place-items-center text-muted">
                    <ReceiptIcon className="size-12" strokeWidth={1.3} />
                    <span className="-mt-8 text-xs font-bold">PDF</span>
                  </div>
                ) : (
                  <img src={`/api/invoices/${invoice.id}/file`} alt="" loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />
                )}
              </div>
              <div className="px-3 py-2">
                <CheckBadge invoice={invoice} />
                <div className="truncate text-sm font-semibold">{supplierName(invoice.supplierId)}</div>
                <div className="text-xs text-muted">{new Date(invoice.createdAt).toLocaleDateString("he-IL")}</div>
              </div>
            </motion.button>
          ))}
        </div>
      </div>

      <InvoiceSheet invoice={open} onClose={() => setOpen(null)} suppliers={suppliers} />
    </Page>
  );
}

function InvoiceSheet({ invoice, onClose, suppliers }: { invoice: Invoice | null; onClose: () => void; suppliers: { id: string; name: string }[] }) {
  const update = useUpdateInvoice();
  const remove = useDeleteInvoice();
  const recheck = useRecheckInvoice();
  const last = useRef<Invoice | null>(null);
  if (invoice) last.current = invoice;
  const shown = invoice ?? last.current;
  return (
    <Sheet open={Boolean(invoice)} onClose={onClose} label="חשבונית" className="md:max-w-2xl">
      {shown && (
        <div className="space-y-4 p-5 pt-14">
          {shown.mime === "application/pdf" ? (
            <a href={`/api/invoices/${shown.id}/file`} target="_blank" rel="noopener" className="flex h-40 items-center justify-center gap-2 rounded-2xl bg-surface font-semibold text-brand-700">
              <ReceiptIcon className="size-6" /> פתיחת ה-PDF
            </a>
          ) : (
            <a href={`/api/invoices/${shown.id}/file`} target="_blank" rel="noopener">
              <img src={`/api/invoices/${shown.id}/file`} alt="חשבונית" className="max-h-[60vh] w-full rounded-2xl bg-surface object-contain" />
            </a>
          )}
          <CheckDetails invoice={shown} />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink/80">ספק</span>
            <Select
              value={shown.supplierId ?? ""}
              onChange={(e) => update.mutate({ id: shown.id, input: { supplierId: e.target.value } }, { onSuccess: () => { toast.success("נשמר"); recheck.mutate(shown.id); }, onError: (err) => toast.error(errorMessage(err)) })}
            >
              <option value="">ללא ספק</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
          <Button
            variant="danger"
            className="w-full"
            loading={remove.isPending}
            onClick={() =>
              confirm("למחוק את החשבונית?") &&
              remove.mutate(shown.id, {
                onSuccess: () => {
                  toast.success("החשבונית נמחקה");
                  onClose();
                },
                onError: (err) => toast.error(errorMessage(err)),
              })
            }
          >
            <TrashIcon className="size-4" /> מחיקה
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/** The invoice-vs-order check (Claude reads the invoice): a small badge on the card. */
function CheckBadge({ invoice }: { invoice: Invoice }) {
  const check = invoice.check;
  if (!check) return null;
  const view: Record<string, [string, string]> = {
    pending: ["בודקים מול ההזמנה…", "bg-gray-100 text-gray-600"],
    ok: [`✓ תואם להזמנה #${check.orderNumber ?? ""}`, "bg-brand-50 text-brand-700"],
    mismatch: ["⚠️ יש פער מול ההזמנה", "bg-red-50 text-red-700"],
    no_order: ["לא נמצאה הזמנה", "bg-amber-50 text-amber-800"],
    failed: ["הבדיקה נכשלה", "bg-amber-50 text-amber-800"],
  };
  const item = view[check.status];
  if (!item) return null;
  return <span className={cn("mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", item[1])}>{item[0]}</span>;
}

function CheckDetails({ invoice }: { invoice: Invoice }) {
  const check = invoice.check;
  const recheck = useRecheckInvoice();
  if (!check || check.status === "skipped") return null;
  const mismatch = check.status === "mismatch";
  return (
    <div className={cn("rounded-2xl p-4 text-sm", mismatch ? "bg-red-50 text-red-900" : check.status === "ok" ? "bg-brand-50 text-brand-900" : "bg-surface text-ink/80")}>
      <div className="flex items-center gap-2 font-semibold">
        <span className="flex-1">
          {check.status === "pending" ? "בודקים את החשבונית מול ההזמנה…" : check.orderNumber ? `בדיקה מול הזמנה #${check.orderNumber}` : "בדיקה מול ההזמנות"}
        </span>
        {check.status !== "pending" && (
          <button type="button" onClick={() => recheck.mutate(invoice.id)} className="text-xs underline">
            בדיקה שוב
          </button>
        )}
      </div>
      {check.summary && <p className="mt-1">{check.summary}</p>}
      {mismatch && (
        <>
          <ul className="mt-2 list-inside list-disc space-y-0.5">
            {check.discrepancies?.map((d, i) => (
              <li key={i}>
                <b>{d.product}</b>: {d.issue}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs opacity-80">הבוט שלח לספק הודעה עם הפערים.</p>
        </>
      )}
    </div>
  );
}
