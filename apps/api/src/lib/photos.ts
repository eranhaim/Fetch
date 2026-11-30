import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { supplierCategoryMeta } from "@fetch/shared";
import type { FastifyBaseLogger } from "fastify";
import sharp from "sharp";
import { config } from "../config.ts";
import { ImageCache } from "../models/imageCache.ts";
import { Product } from "../models/product.ts";
import { Supplier } from "../models/supplier.ts";
import { isAiEnabled, pickProductPhotos, searchProductPhotos } from "./ai.ts";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAX_BYTES = 8 * 1024 * 1024;

const cacheKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[״"׳'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  return fetch(url, { headers: { "user-agent": UA, accept: "*/*", "accept-language": "he-IL,he;q=0.9,en;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(ms) });
}

/** The main image of a product page: og:image, twitter:image, or the first product-looking <img>. */
async function imageFromPage(pageUrl: string): Promise<string | null> {
  try {
    const response = await fetchWithTimeout(pageUrl, 10_000);
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("html")) return null;
    const html = (await response.text()).slice(0, 600_000);
    const meta =
      html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i)?.[1];
    const found = meta ?? html.match(/<img[^>]+src=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i)?.[1];
    return found ? new URL(found.replace(/&amp;/g, "&"), pageUrl).toString() : null;
  } catch {
    return null;
  }
}

/**
 * Downloads an image, checks that it is a real photo of a useful size, and saves it as WebP
 * (max 900 px, on white). Returns our public URL, or null.
 */
async function downloadImage(imageUrl: string): Promise<string | null> {
  try {
    const response = await fetchWithTimeout(imageUrl, 15_000);
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("image/")) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 3_000 || buffer.length > MAX_BYTES) return null;
    const image = sharp(buffer, { limitInputPixels: 40_000_000 });
    const meta = await image.metadata();
    if (!meta.width || !meta.height || meta.width < 180 || meta.height < 180) return null;
    const ratio = meta.width / meta.height;
    if (ratio > 3 || ratio < 0.33) return null; // banners and strips
    const output = await image
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    const name = `${createHash("sha1").update(imageUrl).digest("hex")}.webp`;
    const folder = path.join(config.uploadDir, "catalog");
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, name), output);
    return `/uploads/catalog/${name}`;
  } catch {
    return null;
  }
}

/** Finds photos for a product on the web. Returns saved URLs (best first), up to 6. */
export async function findPhotos(query: { name: string; description: string; supplier: string; category: string }): Promise<string[]> {
  const first = await findPhotosOnce(query, false);
  return first.length > 0 ? first : findPhotosOnce(query, true);
}

async function findPhotosOnce(query: { name: string; description: string; supplier: string; category: string }, generic: boolean): Promise<string[]> {
  const { images, pages } = await searchProductPhotos(query, generic);
  const pageImages = (await Promise.all(pages.map(imageFromPage))).filter((u): u is string => Boolean(u));
  const sources = [...new Set([...pageImages, ...images])].slice(0, 8);
  const saved = [...new Set((await Promise.all(sources.map(downloadImage))).filter((u): u is string => Boolean(u)))];
  if (saved.length === 0) return [];
  // Claude looks at small copies and keeps only clean photos of the product (no logos, banners, collages).
  const thumbs = await Promise.all(
    saved.map(async (url) =>
      (await sharp(path.join(config.uploadDir, url.replace(/^\/uploads\//, ""))).resize({ width: 320, height: 320, fit: "inside" }).jpeg({ quality: 70 }).toBuffer()).toString("base64"),
    ),
  );
  const good = await pickProductPhotos(`${query.name}${query.description ? ` (${query.description})` : ""}`, thumbs);
  return good.map((i) => saved[i]!).slice(0, 6);
}

/** Saves a photo the user chose from the candidates or pasted as a link. */
export async function saveImageFromUrl(url: string): Promise<string | null> {
  if (url.startsWith("/uploads/")) return url;
  return downloadImage(url);
}

// ── Background queue ──────────────────────────────────────────────────

const queue: string[] = [];
const queued = new Set<string>();
let running = 0;
const CONCURRENCY = 2;
let log: FastifyBaseLogger | null = null;

async function processProduct(productId: string): Promise<void> {
  const product = await Product.findById(productId).lean();
  if (!product || product.imageUrl) return;
  const key = cacheKey(`${product.name} ${product.description}`);
  const cached = await ImageCache.findOne({ key }).lean();
  let candidates = cached?.candidates ?? [];
  if (!cached) {
    const supplier = await Supplier.findById(product.supplierId).select({ category: 1 }).lean();
    candidates = await findPhotos({
      name: product.name,
      description: product.description,
      supplier: supplierCategoryMeta(supplier?.category).label,
      category: product.category,
    });
    await ImageCache.updateOne({ key }, { $set: { imageUrl: candidates[0] ?? "", candidates } }, { upsert: true });
  }
  await Product.updateOne(
    { _id: product._id, imageUrl: "" },
    { $set: { imageUrl: candidates[0] ?? "", imageCandidates: candidates, imageStatus: candidates.length ? "found" : "failed" } },
  );
}

function pump() {
  while (running < CONCURRENCY && queue.length > 0) {
    const id = queue.shift()!;
    running++;
    processProduct(id)
      .catch(async (error) => {
        log?.warn({ err: error, productId: id }, "photo search failed");
        await Product.updateOne({ _id: id, imageUrl: "" }, { $set: { imageStatus: "failed" } }).catch(() => undefined);
      })
      .finally(() => {
        running--;
        queued.delete(id);
        pump();
      });
  }
}

/** Queues a web photo search for products without a photo. */
export async function enqueuePhotoSearch(productIds: string[]): Promise<number> {
  if (!isAiEnabled()) return 0;
  const fresh = productIds.filter((id) => !queued.has(id));
  if (fresh.length === 0) return 0;
  await Product.updateMany({ _id: { $in: fresh }, imageUrl: "" }, { $set: { imageStatus: "searching" } });
  for (const id of fresh) {
    queued.add(id);
    queue.push(id);
  }
  pump();
  return fresh.length;
}

/** At start: searches that were running when the server stopped start again. */
export async function initPhotoQueue(logger: FastifyBaseLogger): Promise<void> {
  log = logger;
  const stuck = await Product.find({ imageStatus: "searching", imageUrl: "" }).select({ _id: 1 }).lean();
  if (stuck.length) await enqueuePhotoSearch(stuck.map((p) => p._id.toString()));
}
