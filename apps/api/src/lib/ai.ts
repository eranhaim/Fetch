import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { UNIT_IDS } from "@fetch/shared";
import { z } from "zod";
import { config } from "../config.ts";
import { HttpError } from "./errors.ts";

const MODEL = "claude-opus-5-5";
/** Server-side fallback when a request is declined (routes by refusal category). */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!config.ANTHROPIC_API_KEY) throw new HttpError(503, "שירות ה-AI לא מוגדר בשרת");
  client ??= new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  return client;
}

export const isAiEnabled = () => Boolean(config.ANTHROPIC_API_KEY);

/** Runs tasks with a concurrency limit. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!, index);
    }
  });
  await Promise.all(workers);
  return results;
}

// ── Price list extraction ─────────────────────────────────────────────

const ExtractedRow = z.object({
  supplier: z.string().nullable().describe("Supplier name for this row, if the file says it; else null"),
  name: z.string().describe("Product name in the original language, cleaned"),
  price: z.number().describe("Unit price in ILS (shekels), as a number"),
  price_includes_vat: z.boolean().nullable().describe("true if the price includes VAT, false if before VAT, null if unknown"),
  unit: z.enum(UNIT_IDS).nullable().describe("Unit of sale"),
  pack_size: z.number().nullable().describe("Units inside one pack/case, if stated"),
  sku: z.string().nullable().describe("Product code / SKU / barcode if present"),
  category: z.string().nullable().describe("Product category or section heading (Hebrew), if present"),
});
const ExtractedChunk = z.object({ rows: z.array(ExtractedRow) });
export type ExtractedRow = z.infer<typeof ExtractedRow>;

const EXTRACT_SYSTEM = `You read supplier price lists of Israeli small businesses (cafés, bars, restaurants).
The input is spreadsheet rows as text: "row N: cell | cell | ...". Files are messy: titles, empty rows, section headings, several tables.
Return one entry per orderable product with a price. Skip headings, totals, notes and rows without a price.
- Keep product names in Hebrew as written, without the price or the code in the name.
- price: the unit price in shekels as a number (for example "12.90 ₪" -> 12.9). If there are several prices (for example before and after discount), use the price the business pays.
- price_includes_vat: use the column header or file notes ("כולל מע״מ" / "לפני מע״מ" / "ללא מע״מ"); null if not stated.
- unit: unit=יחידה/יח׳, kg=ק״ג/קילו, liter=ליטר, case=ארגז, pack=מארז/חבילה, carton=קרטון, bottle=בקבוק, tray=מגש, bag=שק, keg=חבית. null if unclear.
- category: the section heading above the product, if any.
- supplier: only when the file shows the supplier per row or per section.`;

/** Extracts product rows from one chunk of spreadsheet text. */
async function extractChunk(chunk: string, context: string): Promise<ExtractedRow[]> {
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(ExtractedChunk) },
    system: EXTRACT_SYSTEM,
    messages: [{ role: "user", content: `${context}\n\nRows:\n${chunk}` }],
  });
  if (response.stop_reason === "refusal") throw new HttpError(422, "לא הצלחנו לקרוא את הקובץ");
  return response.parsed_output?.rows ?? [];
}

/**
 * Reads all product rows of a price list. The text is split into chunks of rows,
 * each with the first rows of its sheet as context (the headers), and read in parallel.
 */
export async function extractPriceList(sheets: { name: string; lines: string[] }[], knownSuppliers: string[]): Promise<ExtractedRow[]> {
  const CHUNK = 90;
  const jobs: { chunk: string; context: string }[] = [];
  for (const sheet of sheets) {
    const header = sheet.lines.slice(0, 4).join("\n");
    for (let start = 0; start < sheet.lines.length; start += CHUNK) {
      jobs.push({
        chunk: sheet.lines.slice(start, start + CHUNK).join("\n"),
        context:
          `Sheet: "${sheet.name}". First rows of this sheet (for column meaning):\n${header}` +
          (knownSuppliers.length ? `\nKnown suppliers of this business: ${knownSuppliers.join(", ")}` : ""),
      });
    }
  }
  const results = await mapLimit(jobs, 4, (job) => extractChunk(job.chunk, job.context));
  return results.flat().filter((r) => r.name.trim() && Number.isFinite(r.price) && r.price >= 0);
}

// ── Photo check (vision) ──────────────────────────────────────────────

const PhotoPick = z.object({
  good: z.array(z.number().int()).describe("Indexes of the good photos, best first"),
});

/**
 * Looks at candidate photos and keeps only clean, realistic photos of the product
 * (web pages often use a logo or a banner as their main image).
 */
export async function pickProductPhotos(product: string, images: string[]): Promise<number[]> {
  if (images.length === 0) return [];
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  images.forEach((data, index) => {
    content.push({ type: "text", text: `Photo ${index}:` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  });
  content.push({
    type: "text",
    text: `Product: "${product}" (Israeli food / supply business catalog).
Which photos are a clean, realistic photo of this product (or, for fresh food and generic items, of this kind of product)?
Reject: logos, icons, drawings, banners, screenshots of web pages or price lists, collages of many products, photos where the product is small or unclear, people.
Return the indexes of the good photos, best first (a clean packshot on a plain background is best). Return an empty list if none is good.`,
  });
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(PhotoPick) },
    messages: [{ role: "user", content }],
  });
  const good = response.parsed_output?.good ?? [];
  return [...new Set(good)].filter((i) => i >= 0 && i < images.length);
}

// ── Product photo search ──────────────────────────────────────────────

const GENERIC_HINT =
  "\nNo exact match was found before: now any clean, realistic photo of this KIND of product is fine (fresh produce, a generic sandwich...). Search in English too, and prefer stock-photo or shop pages.";

/** Asks Claude to search the web and return product pages and image URLs for one product. */
export async function searchProductPhotos(query: { name: string; description: string; supplier: string; category: string }, generic = false): Promise<{ images: string[]; pages: string[] }> {
  const anthropic = getClient();
  const prompt = `Find a real, good-quality product photo for this product, sold in Israel:
Product: ${query.name}
${query.description ? `Details: ${query.description}\n` : ""}Category: ${query.category || "-"}
Supplier type: ${query.supplier || "-"}

Search the web (Israeli supermarket and wholesale sites, manufacturer sites, or international shops for generic items).
Prefer a clean packshot of the exact product (white background), not a recipe, logo, banner or person.${generic ? GENERIC_HINT : ""}
Answer ONLY with JSON: {"images": [direct image URLs you saw, best first], "pages": [product page URLs, best first]} - up to 5 each.`;

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
  let text = "";
  // Server tools can pause a long turn; send it back to let the server continue (max 3 times).
  for (let round = 0; round < 3; round++) {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low" },
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
      messages,
    });
    text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content });
  }
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return { images: [], pages: [] };
  try {
    const parsed = JSON.parse(json) as { images?: unknown; pages?: unknown };
    const urls = (v: unknown) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 5) : []);
    return { images: urls(parsed.images), pages: urls(parsed.pages) };
  } catch {
    return { images: [], pages: [] };
  }
}

// ── Invoice vs order check ────────────────────────────────────────────

const InvoiceCheckResult = z.object({
  order_number: z.number().int().nullable().describe("The order this invoice belongs to, or null if none matches"),
  matches: z.boolean().describe("true if what was invoiced is what was ordered (same products, quantities and prices)"),
  discrepancies: z
    .array(z.object({ product: z.string(), issue: z.string().describe("Short Hebrew description, e.g. 'הוזמנו 3, חויבו 4' or 'מחיר 72 ₪ במקום 75 ₪'") }))
    .describe("Differences between the order and the invoice"),
  summary: z.string().describe("One short Hebrew sentence for the business owner"),
});
export type InvoiceCheckResult = z.infer<typeof InvoiceCheckResult>;

/**
 * Reads a supplier invoice (photo or PDF) and compares it with recent orders from that supplier.
 * Prices in the orders are unit prices in shekels as agreed; small rounding differences (under 1 ₪) are not a discrepancy.
 */
export async function checkInvoiceAgainstOrders(
  file: { data: string; mime: string },
  orders: { orderNumber: number; date: string; items: { name: string; quantity: number; unitPrice: number; priceIncludesVat: boolean }[] }[],
): Promise<InvoiceCheckResult> {
  const document: Anthropic.Beta.BetaContentBlockParam =
    file.mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } }
      : { type: "image", source: { type: "base64", media_type: "image/jpeg", data: file.data } };
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(InvoiceCheckResult) },
    messages: [
      {
        role: "user",
        content: [
          document,
          {
            type: "text",
            text: `This is a supplier invoice / delivery note of an Israeli small business.
Recent orders from this supplier (unit prices in ₪):
${JSON.stringify(orders)}

1. Find the order this invoice belongs to (by date, order number or products).
2. Compare product by product: missing products, extra products, different quantities, different unit prices.
   Note pack sizes (an invoice may count units where the order counts cases). Ignore differences under 1 ₪.
3. Answer in Hebrew.`,
          },
        ],
      },
    ],
  });
  if (!response.parsed_output) throw new Error("invoice check: no result");
  return response.parsed_output;
}

// ── Supplier chat (the bot understands the supplier and asks) ─────────

const SupplierTurn = z.object({
  intent: z.enum(["approve", "cancel_ack", "issue", "question", "other"]).describe(
    "approve = the supplier confirms the order; cancel_ack = confirms he got the cancellation; issue = a problem (missing stock, price, date...); question = he asks something; other",
  ),
  reply: z.string().describe("The bot's short WhatsApp answer to the supplier, in Hebrew, polite, max 2 sentences. Empty if nothing to say."),
  owner_summary: z
    .string()
    .nullable()
    .describe("When the problem or request is clear: one short Hebrew sentence for the business owner (what happened and what he needs to decide). Else null."),
});
export type SupplierTurn = z.infer<typeof SupplierTurn>;

const SUPPLIER_SYSTEM = `You are the WhatsApp ordering bot of Fetch. You talk with a SUPPLIER on behalf of a small business (the customer).
Goals: get a clear answer about the order. If the supplier has a problem (out of stock, price change, delivery date, an invoice difference),
ask short, specific follow-up questions until it is clear (which product, how much he can supply, the new price or date, a credit note...),
then summarise it for the business owner. Never promise anything for the business owner and never change the order yourself:
say you will pass it on. Write natural, short Hebrew. Do not repeat the whole order.`;

export async function supplierTurn(context: {
  businessName: string;
  orderNumber: number;
  status: string;
  items: { name: string; quantity: number }[];
  conversation: { from: string; text: string }[];
}): Promise<SupplierTurn> {
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(SupplierTurn) },
    system: SUPPLIER_SYSTEM,
    messages: [
      {
        role: "user",
        content: `Business: ${context.businessName}. Order #${context.orderNumber}, status: ${context.status}.
Items: ${context.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}

Chat so far (oldest first):
${context.conversation.map((m) => `${m.from === "bot" ? "BOT" : "SUPPLIER"}: ${m.text}`).join("\n")}

Answer the supplier's last message.`,
      },
    ],
  });
  if (!response.parsed_output) throw new Error("supplier turn: no result");
  return response.parsed_output;
}
