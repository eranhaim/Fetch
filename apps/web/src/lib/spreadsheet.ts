import { UNITS, shekelsToAgorot, type ImportRow, type UnitId } from "@fetch/shared";
import { normalizeText } from "./catalog.ts";

export type ImportField = keyof ImportRow;

/** The columns that we can read, with header names in Hebrew and English. */
export const IMPORT_FIELDS: { id: ImportField; label: string; synonyms: string[] }[] = [
  { id: "supplierName", label: "שם ספק", synonyms: ["ספק", "שם ספק", "שם הספק", "supplier", "vendor", "supplier name"] },
  { id: "supplierPhone", label: "וואטסאפ ספק", synonyms: ["טלפון ספק", "וואטסאפ", "ווטסאפ", "וואטסאפ ספק", "נייד ספק", "whatsapp", "supplier phone"] },
  { id: "supplierCategory", label: "סוג ספק", synonyms: ["קטגוריית ספק", "סוג ספק", "supplier category"] },
  { id: "name", label: "שם מוצר", synonyms: ["מוצר", "שם מוצר", "שם המוצר", "פריט", "שם פריט", "product", "item", "name", "product name"] },
  { id: "price", label: "מחיר", synonyms: ["מחיר", "מחיר ליחידה", "מחיר יחידה", "עלות", "price", "unit price"] },
  { id: "unit", label: "יחידת מידה", synonyms: ["יחידה", "יחידת מידה", "יח", "unit", "uom"] },
  { id: "packSize", label: "כמות באריזה", synonyms: ["כמות באריזה", "אריזה", "יח באריזה", "pack", "pack size"] },
  { id: "sku", label: "מק״ט", synonyms: ["מקט", "קוד", "קוד פריט", "ברקוד", "sku", "code", "barcode"] },
  { id: "category", label: "קטגוריה", synonyms: ["קטגוריה", "מחלקה", "category"] },
  { id: "description", label: "תיאור", synonyms: ["תיאור", "description"] },
  { id: "priceIncludesVat", label: "כולל מע״מ", synonyms: ["כולל מעמ", "מחיר כולל מעמ", "vat included", "incl vat"] },
];

export type ColumnMap = Partial<Record<ImportField, number>>;

/** Guesses which column holds which field, from the header row. */
export function guessColumns(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  const normalized = headers.map((h) => normalizeText(String(h ?? "")));
  const used = new Set<number>();
  // Exact matches first, then partial matches.
  for (const exact of [true, false]) {
    for (const field of IMPORT_FIELDS) {
      if (map[field.id] !== undefined) continue;
      const synonyms = field.synonyms.map(normalizeText);
      const index = normalized.findIndex((h, i) => !used.has(i) && h !== "" && synonyms.some((s) => (exact ? h === s : h.includes(s))));
      if (index >= 0) {
        map[field.id] = index;
        used.add(index);
      }
    }
  }
  return map;
}

const UNIT_WORDS: Record<string, UnitId> = {
  "קג": "kg", "קילו": "kg", "kg": "kg", "ליטר": "liter", "ל": "liter", "l": "liter", "liter": "liter",
  "ארגז": "case", "case": "case", "מארז": "pack", "חבילה": "pack", "pack": "pack", "קרטון": "carton", "carton": "carton",
  "בקבוק": "bottle", "bottle": "bottle", "מגש": "tray", "tray": "tray", "שק": "bag", "bag": "bag", "חבית": "keg", "keg": "keg",
  "יחידה": "unit", "יח": "unit", "unit": "unit", "pcs": "unit",
};

function parseUnit(value: unknown): UnitId | undefined {
  const v = normalizeText(String(value ?? "")).replace(/\./g, "");
  if (!v) return undefined;
  return UNIT_WORDS[v] ?? UNITS.find((u) => normalizeText(u.label) === v)?.id;
}

function parseNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  const cleaned = String(value ?? "").replace(/[₪,\s]/g, "").replace(/[^\d.-]/g, "");
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function parseBool(value: unknown): boolean | undefined {
  const v = normalizeText(String(value ?? ""));
  if (!v) return undefined;
  return ["כן", "yes", "true", "1", "v", "✓"].includes(v);
}

const text = (value: unknown, max: number) => {
  const v = String(value ?? "").trim();
  return v ? v.slice(0, max) : undefined;
};

export function toImportRow(cells: unknown[], columns: ColumnMap): ImportRow {
  const cell = (field: ImportField) => (columns[field] === undefined ? undefined : cells[columns[field]!]);
  const price = parseNumber(cell("price"));
  const packSize = parseNumber(cell("packSize"));
  return {
    supplierName: text(cell("supplierName"), 80),
    supplierPhone: text(cell("supplierPhone"), 40),
    supplierCategory: text(cell("supplierCategory"), 60),
    name: text(cell("name"), 120),
    price: price === undefined || price < 0 ? undefined : shekelsToAgorot(price),
    unit: parseUnit(cell("unit")),
    packSize: packSize && packSize > 0 ? packSize : undefined,
    sku: text(cell("sku"), 60),
    category: text(cell("category"), 60),
    description: text(cell("description"), 500),
    priceIncludesVat: parseBool(cell("priceIncludesVat")),
  };
}

/** Reads the first sheet of an Excel / CSV file as rows of cells. SheetJS loads only when needed. */
export async function readSpreadsheet(file: File): Promise<unknown[][]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", codepage: 65001 });
  const sheet = workbook.Sheets[workbook.SheetNames[0]!];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: false });
  return rows.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
}

export async function downloadTemplate(): Promise<void> {
  const XLSX = await import("xlsx");
  const rows = [
    ["ספק", "וואטסאפ ספק", "שם מוצר", "מחיר", "יחידת מידה", "כמות באריזה", "מק״ט", "קטגוריה", "תיאור"],
    ["מחלבת הגבעה", "050-1234567", "חלב 3%", 72, "ארגז", 12, "10231", "חלב", "ארגז 12 קרטונים"],
    ["מחלבת הגבעה", "050-1234567", "שמנת מתוקה 32%", 14, "יחידה", 1, "20410", "שמנת", "1 ליטר"],
    ["מאפיית השכונה", "052-7654321", "קרואסון חמאה", 5.5, "יחידה", 1, "", "מאפים", ""],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = rows[0]!.map(() => ({ wch: 18 }));
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, sheet, "מוצרים");
  XLSX.writeFile(workbook, "fetch-import-template.xlsx");
}
