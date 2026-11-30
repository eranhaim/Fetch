import { UNITS, productCreateSchema, unitMeta, type Product, type UnitId } from "@fetch/shared";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { SearchIcon, TrashIcon } from "../../components/icons.tsx";
import { ImageUpload } from "../../components/ImageUpload.tsx";
import { Button } from "../../components/ui/Button.tsx";
import { Field, Input, MoneyInput, NumberInput, Switch, Textarea } from "../../components/ui/Form.tsx";
import { Sheet } from "../../components/ui/Sheet.tsx";
import { useSearchPhotos } from "../../lib/queries-extra.ts";
import { errorMessage } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { useDeleteProduct, useSaveProduct } from "../../lib/queries.ts";


interface Props {
  supplierId: string;
  category: string;
  categories: string[];
  product: Product | "new" | null;
  onClose: () => void;
}

export function ProductEditSheet({ supplierId, category, categories, product, onClose }: Props) {
  const last = useRef<Product | "new" | null>(null);
  if (product) last.current = product;
  const shown = product ?? last.current;
  return (
    <Sheet open={Boolean(product)} onClose={onClose} label={shown === "new" ? "מוצר חדש" : "עריכת מוצר"}>
      {shown && <ProductForm key={shown === "new" ? "new" : shown.id} supplierId={supplierId} category={category} categories={categories} product={shown === "new" ? null : shown} onClose={onClose} />}
    </Sheet>
  );
}

function ProductForm({ supplierId, categories, product, onClose }: Omit<Props, "product"> & { product: Product | null }) {
  const save = useSaveProduct();
  const remove = useDeleteProduct();
  const [name, setName] = useState(product?.name ?? "");
  const [price, setPrice] = useState<number | null>(product?.price ?? null);
  const [unit, setUnit] = useState<UnitId>(product?.unit ?? "unit");
  const [packSize, setPackSize] = useState<number | null>(product?.packSize ?? 1);
  const [step, setStep] = useState<number | null>(product?.step ?? 1);
  const [productCategory, setCategory] = useState(product?.category ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [notes, setNotes] = useState(product?.notes ?? "");
  const [priceIncludesVat, setPriceIncludesVat] = useState(product?.priceIncludesVat ?? false);
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? "");
  const [candidates, setCandidates] = useState<string[]>(product?.imageCandidates ?? []);
  const search = useSearchPhotos();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const input = {
      supplierId,
      name,
      price: price ?? -1,
      unit,
      packSize: packSize ?? 1,
      step: step ?? 1,
      category: productCategory,
      description,
      sku,
      notes,
      priceIncludesVat,
      imageUrl,
    };
    const parsed = productCreateSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.path[0] === "price" ? "נא להזין מחיר" : i.message])));
      return;
    }
    save.mutate(
      { id: product?.id, input },
      {
        onSuccess: () => {
          toast.success(product ? "המוצר נשמר" : "המוצר נוסף");
          onClose();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const del = () => {
    if (!product || !confirm(`למחוק את "${product.name}"?`)) return;
    remove.mutate(product.id, {
      onSuccess: () => {
        toast.success("המוצר נמחק");
        onClose();
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <div className="p-5 md:p-6">
      <h2 className="mb-5 text-xl font-bold">{product ? "עריכת מוצר" : "מוצר חדש"}</h2>
      <div className="space-y-4">
        <div className="grid grid-cols-[112px_1fr] gap-4">
          <div className="space-y-2">
            <ImageUpload label="העלאת תמונה" value={imageUrl} onChange={setImageUrl} />
          </div>
          <div className="space-y-4">
            <Field label="שם המוצר" error={errors.name}>
              {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} autoFocus={!product} />}
            </Field>
            <Field label="מחיר ליחידה" error={errors.price} hint="כמו במחירון של הספק">
              {(id) => <MoneyInput id={id} value={price} onValueChange={setPrice} invalid={!!errors.price} />}
            </Field>
          </div>
        </div>

        {product && (
          <div className="rounded-2xl bg-surface p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm font-medium text-ink/80">תמונה מהאינטרנט</span>
              <Button size="sm" variant="outline" className="bg-white" loading={search.isPending} onClick={() => search.mutate(product.id, { onSuccess: (r) => { setCandidates(r.candidates); if (!r.candidates.length) toast("לא מצאנו תמונה מתאימה. אפשר להעלות תמונה."); }, onError: (e) => toast.error(errorMessage(e)) })}>
                <SearchIcon className="size-4" /> {candidates.length ? "חיפוש שוב" : "חיפוש תמונה"}
              </Button>
            </div>
            {candidates.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {candidates.map((url) => (
                  <button key={url} type="button" onClick={() => setImageUrl(url)} aria-label="בחירת התמונה" className={cn("aspect-square overflow-hidden rounded-xl bg-white ring-2 transition", imageUrl === url ? "ring-brand-500" : "ring-transparent hover:ring-gray-300")}>
                    <img src={url} alt="" className="size-full object-contain p-1" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <span className="mb-2 block text-sm font-medium text-ink/80">יחידת מידה</span>
          <div className="flex flex-wrap gap-1.5">
            {UNITS.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setUnit(u.id)}
                className={cn("h-9 rounded-full border px-3 text-sm transition", unit === u.id ? "border-ink bg-ink text-white" : "border-line hover:border-gray-300")}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={`יחידות ב${unitMeta(unit).label}`} hint="כמות באריזה">
            {(id) => <NumberInput id={id} value={packSize} onValueChange={setPackSize} />}
          </Field>
          <Field label="כמה מוסיף כל +" hint="לדוגמה: 50 כוסות">
            {(id) => <NumberInput id={id} value={step} onValueChange={setStep} />}
          </Field>
          <Field label="קטגוריה">
            {(id) => (
              <>
                <Input id={id} value={productCategory} onChange={(e) => setCategory(e.target.value)} list="product-categories" placeholder="לדוגמה: גבינות" />
                <datalist id="product-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="מק״ט">
            {(id) => <Input id={id} value={sku} onChange={(e) => setSku(e.target.value)} dir="ltr" className="text-end" />}
          </Field>
        </div>

        <Switch checked={priceIncludesVat} onChange={setPriceIncludesVat} label="המחיר כולל מע״מ" description="כבוי = המחיר לפני מע״מ (כמו ברוב המחירונים)" />

        <Field label="תיאור">
          {(id) => <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="לדוגמה: 1 ליטר, 3% שומן" />}
        </Field>
        <Field label="הערות">
          {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-16" />}
        </Field>
      </div>

      <div className="mt-6 flex gap-2">
        {product && (
          <Button variant="danger" onClick={del} loading={remove.isPending} aria-label="מחיקת המוצר">
            <TrashIcon className="size-4" />
          </Button>
        )}
        <Button size="lg" className="flex-1" onClick={submit} loading={save.isPending}>
          {product ? "שמירה" : "הוספת המוצר"}
        </Button>
      </div>
    </div>
  );
}
