import { formatILS, type ImportResult } from "@fetch/shared";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { DownloadIcon, SpreadsheetIcon, SuccessIcon, UploadIcon, WarningIcon } from "../../components/icons.tsx";
import { Button } from "../../components/ui/Button.tsx";
import { Select } from "../../components/ui/Form.tsx";
import { Spinner } from "../../components/ui/Feedback.tsx";
import { Page, PageHeader, container } from "../../components/ui/Page.tsx";
import { errorMessage } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { useCatalog, useImport } from "../../lib/queries.ts";
import { IMPORT_FIELDS, downloadTemplate, guessColumns, readSpreadsheet, toImportRow, type ColumnMap, type ImportField } from "../../lib/spreadsheet.ts";

type Step = "upload" | "map" | "done";

/** Import suppliers and products from Excel / CSV: upload → map columns → preview → import. */
export function ImportPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const runImport = useImport();
  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<unknown[][]>([]);
  const [columns, setColumns] = useState<ColumnMap>({});
  const [target, setTarget] = useState(params.get("supplier") ?? "");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const headers = rows[0]?.map((h) => String(h ?? "")) ?? [];
  const dataRows = rows.slice(1);
  const parsed = useMemo(() => dataRows.map((r) => toImportRow(r, columns)), [dataRows, columns]);
  const needsSupplier = !target && columns.supplierName === undefined;
  const valid = parsed.filter((r) => (target || r.supplierName) && (!r.name || r.price !== undefined));
  const newSuppliers = target ? 0 : new Set(parsed.map((r) => r.supplierName?.trim()).filter((n) => n && !catalog?.suppliers.some((s) => s.name.trim() === n))).size;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const data = await readSpreadsheet(file);
      if (data.length < 2) throw new Error("לא מצאנו שורות בקובץ");
      setRows(data);
      setColumns(guessColumns(data[0]!.map((h) => String(h ?? ""))));
      setFileName(file.name);
      setStep("map");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "לא הצלחנו לקרוא את הקובץ");
    } finally {
      setReading(false);
    }
  };

  const submit = () => {
    runImport.mutate(
      { targetSupplierId: target || undefined, rows: parsed },
      {
        onSuccess: (data) => {
          setResult(data);
          setStep("done");
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const setColumn = (field: ImportField, value: string) =>
    setColumns((c) => {
      const next = { ...c };
      if (value === "") delete next[field];
      else next[field] = Number(value);
      return next;
    });

  return (
    <Page>
      <PageHeader title="ייבוא מאקסל" subtitle="ספקים, מוצרים ומחירים מקובץ אחד" back="/manage" />
      <div className={cn(container, "max-w-4xl pt-3")}>
        <AnimatePresence mode="wait">
          {step === "upload" && (
            <motion.div key="upload" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-5">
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
                className={cn(
                  "flex cursor-pointer flex-col items-center rounded-[28px] border-2 border-dashed px-6 py-14 text-center transition",
                  dragging ? "border-brand-500 bg-brand-50" : "border-line hover:border-brand-300 hover:bg-brand-50/30",
                )}
              >
                {reading ? (
                  <Spinner className="size-10" />
                ) : (
                  <motion.span animate={{ y: [0, -6, 0] }} transition={{ duration: 2, repeat: Infinity }} className="grid size-20 place-items-center rounded-3xl bg-brand-50 text-brand-600">
                    <UploadIcon className="size-9" />
                  </motion.span>
                )}
                <span className="mt-5 text-xl font-bold">גררו לכאן קובץ, או לחצו לבחירה</span>
                <span className="mt-1.5 text-muted">Excel (xlsx, xls) או CSV. שורה ראשונה = כותרות.</span>
                <input type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-3xl bg-surface p-5">
                  <SpreadsheetIcon className="size-6 text-brand-600" />
                  <h3 className="mt-2 font-bold">אין לכם קובץ מסודר?</h3>
                  <p className="mt-1 text-sm text-muted">הורידו קובץ דוגמה, מלאו אותו והעלו. אפשר גם להעתיק מחירון קיים לתוכו.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => void downloadTemplate()}>
                    <DownloadIcon className="size-4" /> קובץ דוגמה
                  </Button>
                </div>
                <div className="rounded-3xl bg-surface p-5">
                  <h3 className="font-bold">לאיזה ספק?</h3>
                  <p className="mt-1 text-sm text-muted">בחרו ספק, או השאירו "לפי הקובץ" אם יש בקובץ עמודת ספק.</p>
                  <Select value={target} onChange={(e) => setTarget(e.target.value)} className="mt-3 bg-white" aria-label="ספק יעד">
                    <option value="">לפי עמודת הספק בקובץ</option>
                    {catalog?.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </motion.div>
          )}

          {step === "map" && (
            <motion.div key="map" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-5">
              <div className="rounded-3xl border border-line p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <SpreadsheetIcon className="size-5 text-brand-600" />
                  <span className="font-semibold">{fileName}</span>
                  <span className="text-muted">· {dataRows.length} שורות</span>
                  <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setStep("upload")}>
                    קובץ אחר
                  </Button>
                </div>
                <h2 className="mt-5 text-lg font-bold">התאמת עמודות</h2>
                <p className="text-sm text-muted">ניחשנו לפי הכותרות. תקנו אם צריך.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {IMPORT_FIELDS.filter((f) => !target || !f.id.startsWith("supplier")).map((field) => (
                    <label key={field.id} className="block">
                      <span className="mb-1 block text-sm font-medium text-ink/80">{field.label}</span>
                      <Select value={columns[field.id] ?? ""} onChange={(e) => setColumn(field.id, e.target.value)}>
                        <option value="">— לא בקובץ —</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `עמודה ${i + 1}`}
                          </option>
                        ))}
                      </Select>
                    </label>
                  ))}
                </div>
                <label className="mt-4 block max-w-sm">
                  <span className="mb-1 block text-sm font-medium text-ink/80">ספק יעד</span>
                  <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">לפי עמודת הספק בקובץ</option>
                    {catalog?.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>

              <div className="overflow-hidden rounded-3xl border border-line">
                <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface/60 px-5 py-3 text-sm">
                  <span className="font-semibold">תצוגה מקדימה</span>
                  <span className="text-muted">{valid.length} שורות תקינות</span>
                  {newSuppliers > 0 && <span className="text-brand-700">{newSuppliers} ספקים חדשים ייווצרו</span>}
                  {parsed.length - valid.length > 0 && <span className="text-amber-700">{parsed.length - valid.length} שורות ידולגו</span>}
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white text-start text-muted shadow-[0_1px_0_var(--color-line)]">
                      <tr>
                        {!target && <th className="px-4 py-2.5 text-start font-medium">ספק</th>}
                        <th className="px-4 py-2.5 text-start font-medium">מוצר</th>
                        <th className="px-4 py-2.5 text-start font-medium">מחיר</th>
                        <th className="px-4 py-2.5 text-start font-medium">יחידה</th>
                        <th className="px-4 py-2.5 text-start font-medium">מק״ט</th>
                        <th className="px-4 py-2.5 text-start font-medium">קטגוריה</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {parsed.slice(0, 100).map((r, i) => {
                        const bad = !(target || r.supplierName) || (r.name && r.price === undefined);
                        return (
                          <tr key={i} className={bad ? "bg-amber-50/70" : undefined}>
                            {!target && <td className="px-4 py-2">{r.supplierName ?? <span className="text-amber-700">חסר</span>}</td>}
                            <td className="px-4 py-2 font-medium">{r.name ?? <span className="text-muted">רק ספק</span>}</td>
                            <td className="px-4 py-2 tabular">{r.price !== undefined ? formatILS(r.price) : r.name ? <span className="text-amber-700">חסר</span> : ""}</td>
                            <td className="px-4 py-2">{r.unit ?? ""}</td>
                            <td className="px-4 py-2" dir="ltr">{r.sku ?? ""}</td>
                            <td className="px-4 py-2">{r.category ?? ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {needsSupplier && (
                <p className="flex items-center gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                  <WarningIcon className="size-4" /> בחרו עמודת ספק, או ספק יעד אחד לכל השורות.
                </p>
              )}
              <Button size="lg" className="w-full" disabled={needsSupplier || valid.length === 0} loading={runImport.isPending} onClick={submit}>
                ייבוא {valid.length} שורות
              </Button>
            </motion.div>
          )}

          {step === "done" && result && (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="rounded-[28px] bg-gradient-to-br from-brand-50 to-white p-8 text-center">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", delay: 0.1 }} className="inline-block">
                <SuccessIcon className="size-16 text-brand-500" />
              </motion.span>
              <h2 className="mt-3 text-2xl font-extrabold">הייבוא הסתיים</h2>
              <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
                <Stat label="ספקים חדשים" value={result.suppliersCreated} />
                <Stat label="מוצרים חדשים" value={result.productsCreated} />
                <Stat label="מוצרים עודכנו" value={result.productsUpdated} />
              </div>
              {result.skipped.length > 0 && (
                <div className="mx-auto mt-5 max-w-md rounded-2xl bg-amber-50 p-4 text-start text-sm text-amber-900">
                  <p className="font-semibold">{result.skipped.length} שורות דולגו:</p>
                  <ul className="mt-1 list-inside list-disc">
                    {result.skipped.slice(0, 5).map((s) => (
                      <li key={s.row}>
                        שורה {s.row + 1}: {s.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-7 flex justify-center gap-3">
                <Button onClick={() => navigate(target ? `/manage/suppliers/${target}` : "/manage")}>לספקים</Button>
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card">
      <div className="text-3xl font-extrabold text-brand-600 tabular">{value}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </div>
  );
}
