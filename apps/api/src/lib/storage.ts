import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { config } from "../config.ts";
import { HttpError } from "./errors.ts";

const MAX_SIDE = 1200;

/**
 * Saves an uploaded image as WebP (max 1200 px, EXIF orientation applied, metadata removed).
 * Returns the public URL. Local disk for now; object storage later.
 */
export async function saveImage(accountId: string, input: Buffer): Promise<string> {
  let output: Buffer;
  try {
    output = await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new HttpError(400, "הקובץ אינו תמונה תקינה");
  }
  const folder = path.join(config.uploadDir, accountId);
  await mkdir(folder, { recursive: true });
  const fileName = `${randomUUID()}.webp`;
  await writeFile(path.join(folder, fileName), output);
  return `/uploads/${accountId}/${fileName}`;
}
