import type { FastifyInstance } from "fastify";
import { auth } from "../lib/auth.ts";
import { HttpError } from "../lib/errors.ts";
import { saveImage } from "../lib/storage.ts";

export async function uploadRoutes(app: FastifyInstance) {
  app.post("/api/uploads", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request) => {
    const file = await request.file();
    if (!file) throw new HttpError(400, "לא נבחר קובץ");
    if (!file.mimetype.startsWith("image/")) throw new HttpError(400, "ניתן להעלות תמונות בלבד");
    let buffer: Buffer;
    try {
      buffer = await file.toBuffer();
    } catch {
      throw new HttpError(413, "התמונה גדולה מדי (עד 10MB)");
    }
    const url = await saveImage(auth(request).accountId.toString(), buffer);
    return { url };
  });
}
