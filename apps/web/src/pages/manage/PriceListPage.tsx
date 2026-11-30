import { formatILS, grossPrice, type PriceListChange, type PriceListPreview, type PriceListResult } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { SparklesIcon, SpreadsheetIcon, SuccessIcon, TrendDownIcon, TrendUpIcon, UploadIcon, WarningIcon } from "../../components/icons.tsx";
import { Button } from "../../components/ui/Button.tsx";
import { Select } from "../../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../../components/ui/Page.tsx";
import { errorMessage } from "../../lib/api.ts";
import { useVatRate } from "../../lib/cart.ts";
import { cn } from "../../lib/cn.ts";
import { useCatalog } from "../../lib/queries.ts";
import { parsePriceList, useApplyPriceList, useIsTeam } from "../../lib/queries-extra.ts";

type Step = "upload" | "reading" | "review" | "done";

const READING_TIPS = ["קוראים את הגיליונות…", "מזהים שמות מוצרים ומחירים…", "משווים למחירון הקיים…", "עוד רגע…"];

/**
 * Price list upload (stage 2): the owner uploads any Excel / CSV, Claude reads it,
 * and the owner approves the changes: new products, price changes, products to remove.
 */
export function PriceListPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const isTeam = useIsTeam();
  const apply = useApplyPriceList();
  const vatRate = useVatRate();
  const [step, setStep] = useState<Step>("upload");
  const [target, setTarget] = useState(params.get("supplier") ?? "");
  const [preview, setPreview] = useState<PriceListPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remove, setRemove] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<PriceListResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tip, setTip] = useState(0);

  const groups = useMemo(() => {
    const changes = preview?.changes ?? [];
    return {
      new: changes.filter((c) => c.kind === "new"),
      price: changes.filter((c) => c.kind === "price"),
      same: changes.filter((c) => c.kind === "same"),
      unknown: changes.filter((c) => c.kind === "unknown_supplier"),
    };
  }, [preview]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setStep("reading");
    setTip(0);
    const timer = window.setInterval(() => setTip((t) => Math.min(t + 1, READING_TIPS.length - 1)), 4000);
    try {
      const data = await parsePriceList(file, target);
      setPreview(data);
      // Default: everything new and every price change is selected; the team may also create unknown suppliers.
      setSelected(new Set(data.changes.filter((c) => c.kind === "new" || c.kind === "price" || (isTeam && c.kind === "unknown_supplier" && c.supplierName)).map((c) => c.key)));
      setRemove(new Set());
      setStep("review");
    } catch (error) {
      toast.error(errorMessage(error));
      setStep("upload");
    } finally {
      window.clearInterval(timer);
    }
  };

  const toggle = (set: Set<string>, key: string, update: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    update(next);
  };

  const submit = () => {
    if (!preview) return;
    const items = preview.changes
      .filter((c) => selected.has(c.key))
      .map((c) => ({
        productId: c.productId,
        supplierId: c.supplierId,
        supplierName: c.kind === "unknown_supplier" ? c.supplierName : undefined,
        name: c.name,
        price: c.price,
        priceIncludesVat: c.priceIncludesVat,
        unit: c.unit as never,
        packSize: c.packSize,
        sku: c.sku,
        category: c.category,
      }));
    apply.mutate(
      { items, deleteProductIds: [...remove] },
      {
        onSuccess: (data) => {
          setResult(data);
          setStep("done");
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const count = selected.size + remove.size;

  return (
    <Page>
      <PageHeader title="העלאת מחירון" subtitle="כל קובץ Excel – המערכת קוראת אותו לבד" back="/manage" />
      <div className={cn(container, "max-w-4xl pt-3")}>
        <AnimatePresence mode="wait">
          {step === "upload" && (
            <motion.div key="upload" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void onFile(e.dataTransfer.files[0]);
                }}
                className={cn("flex cursor-pointer flex-col items-center rounded-[28px] border-2 border-dashed px-6 py-14 text-center transition", dragging ? "border-brand-500 bg-brand-50" : "border-line hover:border-brand-300 hover:bg-brand-50/30")}
              >
                <motion.span animate={{ y: [0, -6, 0] }} transition={{ duration: 2, repeat: Infinity }} className="grid size-20 place-items-center rounded-3xl bg-brand-50 text-brand-600">
                  <UploadIcon className="size-9" />
                </motion.span>
                <span className="mt-5 text-xl font-bold">גררו לכאן את המחירון, או לחצו לבחירה</span>
                <span className="mt-1.5 max-w-md text-muted">Excel או CSV, בכל מבנה. המערכת מזהה מוצרים, מחירים, יחידות ומק״טים, ומראה לכם מה השתנה לפני שמירה.</span>
                <input type="file" accept=".xlsx,.xls,.xlsm,.csv,.ods" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              </label>
              <div className="rounded-3xl bg-surface p-5">
                <h3 className="font-bold">של איזה ספק המחירון?</h3>
                <p className="mt-1 text-sm text-muted">בחרו ספק, או השאירו "לפי הקובץ" כשבקובץ יש כמה ספקים.</p>
                <Select value={target} onChange={(e) => setTarget(e.target.value)} className="mt-3 bg-white" aria-label="ספק">
                  <option value="">לפי הקובץ</option>
                  {catalog?.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            </motion.div>
          )}

          {step === "reading" && (
            <motion.div key="reading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center rounded-[28px] bg-gradient-to-br from-brand-50 to-white px-6 py-16 text-center">
              <motion.div animate={{ rotate: 360 }} transition={{ duration: 3, repeat: Infinity, ease: "linear" }} className="grid size-20 place-items-center rounded-full bg-white shadow-card">
                <SparklesIcon className="size-9 text-brand-500" />
              </motion.div>
              <h2 className="mt-6 text-2xl font-extrabold">קוראים את המחירון</h2>
              <AnimatePresence mode="wait">
                <motion.p key={tip} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="mt-2 text-muted">
                  {READING_TIPS[tip]}
                </motion.p>
              </AnimatePresence>
              <p className="mt-4 text-sm text-muted">מחירון גדול לוקח עד דקה.</p>
            </motion.div>
          )}

          {step === "review" && preview && (
            <motion.div key="review" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface px-4 py-3 text-sm">
                <SpreadsheetIcon className="size-5 text-brand-600" />
                <span className="font-semibold">{preview.fileName}</span>
                <span className="text-muted">· נמצאו {preview.changes.length} מוצרים</span>
                <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setStep("upload")}>
                  קובץ אחר
                </Button>
              </div>

              <ChangeGroup title="מוצרים חדשים" tone="new" items={groups.new} selected={selected} onToggle={(k) => toggle(selected, k, setSelected)} vatRate={vatRate} />
              <ChangeGroup title="שינויי מחיר" tone="price" items={groups.price} selected={selected} onToggle={(k) => toggle(selected, k, setSelected)} vatRate={vatRate} />
              {groups.unknown.length > 0 && (
                <ChangeGroup
                  title={isTeam ? "ספקים חדשים (ייווצרו)" : "ספק שלא קיים במערכת"}
                  note={isTeam ? undefined : "השורות האלה שייכות לספק שעוד לא הוגדר. צוות Fetch יוסיף אותו, ואז תעלו את הקובץ שוב."}
                  tone="unknown"
                  items={groups.unknown}
                  selected={selected}
                  onToggle={(k) => isTeam && toggle(selected, k, setSelected)}
                  disabled={!isTeam}
                  vatRate={vatRate}
                />
              )}
              {preview.missing.length > 0 && (
                <section className="overflow-hidden rounded-3xl border border-line">
                  <div className="border-b border-line bg-surface/60 px-5 py-3">
                    <h3 className="font-bold">לא מופיעים בקובץ ({preview.missing.length})</h3>
                    <p className="text-sm text-muted">מוצרים שיש במערכת ואין במחירון. סמנו מה למחוק.</p>
                  </div>
                  <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                    {preview.missing.map((m) => (
                      <li key={m.productId}>
                        <label className="flex cursor-pointer items-center gap-3 px-5 py-2.5">
                          <input type="checkbox" checked={remove.has(m.productId)} onChange={() => toggle(remove, m.productId, setRemove)} className="size-5 accent-red-500" />
                          <span className="flex-1 truncate">{m.name}</span>
                          <span className="text-sm text-muted">{m.supplierName}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {groups.same.length > 0 && <p className="text-center text-sm text-muted">{groups.same.length} מוצרים ללא שינוי.</p>}

              <div className="sticky bottom-20 z-20 md:bottom-4">
                <Button size="lg" className="w-full shadow-float" disabled={count === 0} loading={apply.isPending} onClick={submit}>
                  עדכון המחירון ({count} שינויים)
                </Button>
              </div>
            </motion.div>
          )}

          {step === "done" && result && (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="rounded-[28px] bg-gradient-to-br from-brand-50 to-white p-8 text-center">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", delay: 0.1 }} className="inline-block">
                <SuccessIcon className="size-16 text-brand-500" />
              </motion.span>
              <h2 className="mt-3 text-2xl font-extrabold">המחירון עודכן</h2>
              <div className="mx-auto mt-6 grid max-w-lg grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="חדשים" value={result.created} />
                <Stat label="עודכנו" value={result.updated} />
                <Stat label="נמחקו" value={result.deleted} />
                <Stat label="ספקים חדשים" value={result.suppliersCreated} />
              </div>
              {result.created > 0 && <p className="mt-5 text-sm text-muted">המערכת מחפשת עכשיו תמונות למוצרים החדשים. הן יופיעו תוך כמה דקות.</p>}
              <div className="mt-7 flex justify-center gap-3">
                <Button onClick={() => navigate("/manage")}>למחירון</Button>
                <Button variant="outline" onClick={() => navigate("/")}>
                  להזמנה
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Page>
  );
}

function ChangeGroup({
  title,
  note,
  tone,
  items,
  selected,
  onToggle,
  disabled,
  vatRate,
}: {
  title: string;
  note?: string;
  tone: "new" | "price" | "unknown";
  items: PriceListChange[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  disabled?: boolean;
  vatRate: number;
}) {
  if (items.length === 0) return null;
  const dot = tone === "new" ? "bg-brand-500" : tone === "price" ? "bg-amber-400" : "bg-gray-400";
  return (
    <section className="overflow-hidden rounded-3xl border border-line">
      <div className="flex items-center gap-2 border-b border-line bg-surface/60 px-5 py-3">
        <span className={cn("size-2.5 rounded-full", dot)} />
        <h3 className="font-bold">
          {title} ({items.length})
        </h3>
      </div>
      {note && (
        <p className="flex items-center gap-2 border-b border-line bg-amber-50 px-5 py-2.5 text-sm text-amber-900">
          <WarningIcon className="size-4 shrink-0" /> {note}
        </p>
      )}
      <ul className="max-h-96 divide-y divide-line overflow-y-auto">
        {items.map((c) => {
          const price = grossPrice(c.price, c.priceIncludesVat, vatRate);
          const old = c.oldPrice !== undefined ? grossPrice(c.oldPrice, c.priceIncludesVat, vatRate) : undefined;
          const up = old !== undefined && price > old;
          return (
            <li key={c.key}>
              <label className={cn("flex items-center gap-3 px-5 py-2.5", disabled ? "cursor-default" : "cursor-pointer")}>
                <input type="checkbox" disabled={disabled} checked={selected.has(c.key)} onChange={() => onToggle(c.key)} className="size-5 accent-[var(--color-brand-500)]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {c.supplierName || "ספק לא ידוע"}
                    {c.category && ` · ${c.category}`}
                    {c.sku && ` · ${c.sku}`}
                  </span>
                </span>
                {old !== undefined && <span className="text-sm text-muted line-through tabular">{formatILS(old)}</span>}
                <span className={cn("flex items-center gap-1 font-semibold tabular", old === undefined ? "" : up ? "text-red-600" : "text-brand-700")}>
                  {old !== undefined && (up ? <TrendUpIcon className="size-4" /> : <TrendDownIcon className="size-4" />)}
                  {formatILS(price)}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card">
      <div className="text-3xl font-extrabold text-brand-600 tabular">{value}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </div>
  );
}
