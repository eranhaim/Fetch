import { useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, uploadImage } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { CloseIcon, ImagePlusIcon, SpinnerIcon } from "./icons.tsx";

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  label: string;
  /** "square" for logos and products, "wide" for covers. */
  shape?: "square" | "wide";
  className?: string;
}

export function ImageUpload({ value, onChange, label, shape = "square", className }: ImageUploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("ניתן להעלות תמונות בלבד");
      return;
    }
    setBusy(true);
    try {
      onChange(await uploadImage(file));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files[0]);
        }}
        aria-label={label}
        className={cn(
          "group relative grid w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed transition",
          shape === "wide" ? "aspect-[16/7]" : "aspect-square",
          dragging ? "border-brand-500 bg-brand-50" : value ? "border-transparent" : "border-line bg-surface hover:border-brand-300 hover:bg-brand-50/40",
        )}
      >
        {value ? (
          <>
            <img src={value} alt="" className="absolute inset-0 size-full object-cover" />
            <span className="absolute inset-0 grid place-items-center bg-black/40 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100">החלפת תמונה</span>
          </>
        ) : (
          <span className="flex flex-col items-center gap-1.5 p-3 text-center text-sm text-muted">
            {busy ? <SpinnerIcon className="size-6 animate-spin text-brand-500" /> : <ImagePlusIcon className="size-6" />}
            {label}
          </span>
        )}
        {busy && value && <SpinnerIcon className="absolute size-7 animate-spin text-white" />}
      </button>
      {value && !busy && (
        <button type="button" onClick={() => onChange("")} aria-label="הסרת התמונה" className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-white/90 shadow transition hover:bg-white">
          <CloseIcon className="size-4" />
        </button>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}
