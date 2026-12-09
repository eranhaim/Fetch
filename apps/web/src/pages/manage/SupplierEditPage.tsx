import { SUPPLIER_CATEGORIES, WEEKDAYS, formatILS, formatPhone, supplierCreateSchema, type Product, type SupplierInput } from "@fetch/shared";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { EyeIcon, EyeOffIcon, HeartIcon, PlusIcon, SearchIcon, SpreadsheetIcon, TrashIcon } from "../../components/icons.tsx";
import { ImageUpload } from "../../components/ImageUpload.tsx";
import { Button, LinkButton } from "../../components/ui/Button.tsx";
import { EmptyState, FullScreenLoader } from "../../components/ui/Feedback.tsx";
import { Field, FormSection, Input, MoneyInput, Textarea } from "../../components/ui/Form.tsx";
import { Page, PageHeader, container } from "../../components/ui/Page.tsx";
import { ProductImage } from "../../components/Visuals.tsx";
import { errorMessage, fieldErrors } from "../../lib/api.ts";
import { normalizeText } from "../../lib/catalog.ts";
import { cn } from "../../lib/cn.ts";
import { useCatalog, useDeleteSupplier, useSaveSupplier, useToggleProduct } from "../../lib/queries.ts";
import { useIsTeam } from "../../lib/queries-extra.ts";
import { ProductEditSheet } from "./ProductEditSheet.tsx";

type Form = Required<Omit<SupplierInput, "minOrder" | "deliveryFee">> & { minOrder: number | null; deliveryFee: number | null };

const EMPTY: Form = {
  name: "",
  category: "other",
  contactName: "",
  whatsappPhone: "",
  phone: "",
  minOrder: 0,
  deliveryDays: [],
  orderCutoffTime: "",
  deliveryFee: 0,
  paymentTerms: "",
  orderNotes: "",
  logoUrl: "",
  coverUrl: "",
};

export function SupplierEditPage() {
  const { supplierId } = useParams();
  const { data: catalog, isPending } = useCatalog();
  const isNew = !supplierId;
  const supplier = catalog?.suppliers.find((s) => s.id === supplierId);

  if (isPending) return <FullScreenLoader />;
  if (!isNew && !supplier) return <EmptyState emoji="🔍" title="הספק לא נמצא" />;

  const initial: Form = supplier
    ? {
        name: supplier.name,
        category: supplier.category,
        contactName: supplier.contactName,
        whatsappPhone: supplier.whatsappPhone ? formatPhone(supplier.whatsappPhone) : "",
        phone: supplier.phone ? formatPhone(supplier.phone) : "",
        minOrder: supplier.minOrder,
        deliveryDays: supplier.deliveryDays,
        orderCutoffTime: supplier.orderCutoffTime,
        deliveryFee: supplier.deliveryFee,
        paymentTerms: supplier.paymentTerms,
        orderNotes: supplier.orderNotes,
        logoUrl: supplier.logoUrl,
        coverUrl: supplier.coverUrl,
      }
    : EMPTY;

  return <SupplierForm key={supplierId ?? "new"} supplierId={supplierId} initial={initial} products={(catalog?.products ?? []).filter((p) => p.supplierId === supplierId)} />;
}

function SupplierForm({ supplierId, initial, products }: { supplierId?: string; initial: Form; products: Product[] }) {
  const navigate = useNavigate();
  const save = useSaveSupplier();
  const remove = useDeleteSupplier();
  const [form, setForm] = useState<Form>(initial);
  const isTeam = useIsTeam();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };

  const submit = () => {
    const input = { ...form, minOrder: form.minOrder ?? 0, deliveryFee: form.deliveryFee ?? 0 };
    const parsed = supplierCreateSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      toast.error(parsed.error.issues[0]?.message ?? "נא לתקן את הטופס");
      return;
    }
    save.mutate(
      { id: supplierId, input },
      {
        onSuccess: ({ supplier }) => {
          toast.success(supplierId ? "הספק נשמר" : "הספק נוסף! עכשיו נוסיף מוצרים");
          if (!supplierId) navigate(`/manage/suppliers/${supplier.id}`, { replace: true });
        },
        onError: (error) => {
          setErrors(fieldErrors(error));
          toast.error(errorMessage(error));
        },
      },
    );
  };

  const deleteSupplier = () => {
    if (!supplierId || !confirm(`למחוק את "${initial.name}"? המוצרים שלו ייעלמו מהקטלוג. הזמנות קודמות יישמרו.`)) return;
    remove.mutate(supplierId, {
      onSuccess: () => {
        toast.success("הספק הוסר");
        navigate("/manage", { replace: true });
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const toggleDay = (day: number) =>
    set("deliveryDays", form.deliveryDays.includes(day) ? form.deliveryDays.filter((d) => d !== day) : [...form.deliveryDays, day].sort());

  return (
    <Page>
      <PageHeader
        title={supplierId ? initial.name : "ספק חדש"}
        back="/manage"
        actions={
          isTeam ? (
            <Button onClick={submit} loading={save.isPending} size="sm">
              שמירה
            </Button>
          ) : undefined
        }
      />
      <div className={cn(container, "grid grid-cols-1 gap-5 pt-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start")}>
        <fieldset disabled={!isTeam} className="min-w-0 space-y-5">
          {!isTeam && (
            <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-muted">פרטי הספק מנוהלים על ידי צוות Fetch. לשינוי, פנו אלינו. את המוצרים והמחירים אפשר לעדכן כאן.</p>
          )}
          <FormSection title="פרטי הספק">
            <Field label="שם הספק" error={errors.name}>
              {(id) => <Input id={id} value={form.name} onChange={(e) => set("name", e.target.value)} invalid={!!errors.name} placeholder="לדוגמה: מחלבת הגבעה" />}
            </Field>
            <div>
              <span className="mb-2 block text-sm font-medium text-ink/80">קטגוריה</span>
              <div className="flex flex-wrap gap-2">
                {SUPPLIER_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set("category", c.id)}
                    aria-pressed={form.category === c.id}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition active:scale-95",
                      form.category === c.id ? "border-brand-500 bg-brand-50 font-semibold text-brand-800" : "border-line hover:border-gray-300",
                    )}
                  >
                    {c.emoji} {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-[1fr_2fr] gap-3">
              <ImageUpload label="לוגו" value={form.logoUrl} onChange={(url) => set("logoUrl", url)} />
              <ImageUpload label="תמונת רקע" shape="wide" value={form.coverUrl} onChange={(url) => set("coverUrl", url)} className="self-start" />
            </div>
          </FormSection>

          <FormSection title="יצירת קשר" description="לאן נשלחות ההזמנות">
            <Field label="מספר וואטסאפ לקבלת הזמנות" error={errors.whatsappPhone} hint="ההזמנה תישלח לכאן, מהוואטסאפ שלכם">
              {(id) => <Input id={id} value={form.whatsappPhone} onChange={(e) => set("whatsappPhone", e.target.value)} invalid={!!errors.whatsappPhone} inputMode="tel" dir="ltr" className="text-end" placeholder="050-0000000" />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="שם איש הקשר" error={errors.contactName}>
                {(id) => <Input id={id} value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />}
              </Field>
              <Field label="טלפון נוסף" error={errors.phone}>
                {(id) => <Input id={id} value={form.phone} onChange={(e) => set("phone", e.target.value)} invalid={!!errors.phone} inputMode="tel" dir="ltr" className="text-end" />}
              </Field>
            </div>
          </FormSection>

          <FormSection title="תנאי הזמנה">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="מינימום הזמנה (כולל מע״מ)" error={errors.minOrder}>
                {(id) => <MoneyInput id={id} value={form.minOrder} onValueChange={(v) => set("minOrder", v)} />}
              </Field>
              <Field label="דמי משלוח (לפני מע״מ)" error={errors.deliveryFee}>
                {(id) => <MoneyInput id={id} value={form.deliveryFee} onValueChange={(v) => set("deliveryFee", v)} />}
              </Field>
            </div>
            <div>
              <span className="mb-2 block text-sm font-medium text-ink/80">ימי אספקה</span>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleDay(d.id)}
                    aria-pressed={form.deliveryDays.includes(d.id)}
                    className={cn(
                      "grid size-11 place-items-center rounded-full border text-[15px] font-semibold transition active:scale-90",
                      form.deliveryDays.includes(d.id) ? "border-brand-500 bg-brand-500 text-white" : "border-line hover:border-gray-300",
                    )}
                  >
                    {d.short}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="שעה אחרונה להזמנה" error={errors.orderCutoffTime}>
                {(id) => <Input id={id} type="time" value={form.orderCutoffTime} onChange={(e) => set("orderCutoffTime", e.target.value)} dir="ltr" className="text-end" />}
              </Field>
              <Field label="תנאי תשלום">
                {(id) => <Input id={id} value={form.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} placeholder="שוטף + 30" />}
              </Field>
            </div>
            <Field label="הערות קבועות לכל הזמנה" hint="יופיעו בכל הודעה לספק">
              {(id) => <Textarea id={id} value={form.orderNotes} onChange={(e) => set("orderNotes", e.target.value)} placeholder="לדוגמה: אספקה עד 07:00, כניסה מהחצר" />}
            </Field>
          </FormSection>

          {supplierId && isTeam && (
            <Button variant="danger" onClick={deleteSupplier} loading={remove.isPending} className="w-full">
              <TrashIcon className="size-4" /> מחיקת הספק
            </Button>
          )}
        </fieldset>

        {supplierId ? (
          <ProductsPanel supplierId={supplierId} category={form.category} products={products} />
        ) : (
          <div className="hidden rounded-3xl bg-surface p-8 text-center text-muted lg:block">
            <div className="text-5xl">📦</div>
            <p className="mt-3">אחרי השמירה תוכלו להוסיף מוצרים ומחירים, או לייבא אותם מאקסל.</p>
          </div>
        )}
      </div>
    </Page>
  );
}

function ProductsPanel({ supplierId, category, products }: { supplierId: string; category: string; products: Product[] }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const toggle = useToggleProduct();
  const visible = useMemo(() => {
    const q = normalizeText(query);
    return q ? products.filter((p) => normalizeText(`${p.name} ${p.sku} ${p.category}`).includes(q)) : products;
  }, [products, query]);
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];

  return (
    <section className="rounded-3xl border border-line bg-white p-5 md:p-6 lg:sticky lg:top-24">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-bold">
          מוצרים ומחירים <span className="font-normal text-muted">({products.length})</span>
        </h2>
        <LinkButton to={`/manage/pricelist?supplier=${supplierId}`} variant="ghost" size="sm">
          <SpreadsheetIcon className="size-4" /> מחירון
        </LinkButton>
        <Button size="sm" onClick={() => setEditing("new")}>
          <PlusIcon className="size-4" /> מוצר
        </Button>
      </div>
      {products.length > 6 && (
        <div className="relative mt-4">
          <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש מוצר" className="ps-9" aria-label="חיפוש מוצר" />
        </div>
      )}
      <ul className="mt-3 max-h-[70vh] divide-y divide-line overflow-y-auto">
        {visible.map((p) => (
          <li key={p.id} className={cn("flex items-center gap-3 py-2.5", p.hidden && "opacity-50")}>
            <button type="button" onClick={() => setEditing(p)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
              <div className="size-12 shrink-0 overflow-hidden rounded-xl bg-surface">
                <ProductImage product={p} />
              </div>
              <div className="min-w-0">
                <div className="truncate font-medium">{p.name}</div>
                <div className="truncate text-[13px] text-muted">
                  {formatILS(p.price)} · {p.category || "כללי"}
                  {p.sku && ` · ${p.sku}`}
                </div>
              </div>
            </button>
            <button type="button" onClick={() => toggle.mutate({ id: p.id, patch: { favorite: !p.favorite } })} aria-label="מועדף" aria-pressed={p.favorite} className="grid size-9 place-items-center rounded-full hover:bg-surface">
              <HeartIcon className={cn("size-[18px]", p.favorite ? "fill-rose-500 text-rose-500" : "text-ink/40")} />
            </button>
            <button type="button" onClick={() => toggle.mutate({ id: p.id, patch: { hidden: !p.hidden } })} aria-label={p.hidden ? "הצגה בקטלוג" : "הסתרה מהקטלוג"} className="grid size-9 place-items-center rounded-full hover:bg-surface">
              {p.hidden ? <EyeOffIcon className="size-[18px] text-ink/40" /> : <EyeIcon className="size-[18px] text-ink/60" />}
            </button>
          </li>
        ))}
        {products.length === 0 && (
          <li className="py-10 text-center text-muted">
            <div className="text-4xl">🛒</div>
            <p className="mt-2">עוד אין מוצרים. הוסיפו מוצר או ייבאו מאקסל.</p>
          </li>
        )}
      </ul>
      <ProductEditSheet supplierId={supplierId} category={category} categories={categories} product={editing} onClose={() => setEditing(null)} />
    </section>
  );
}
