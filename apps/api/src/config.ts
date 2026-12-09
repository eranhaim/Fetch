import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  UPLOAD_DIR: z.string().default("uploads"),
  WEB_DIST: z.string().optional(),
  /** The root admin password for /admin. Without it, only admins from the database can sign in. */
  ADMIN_PASSWORD: z.string().optional(),
  /** Claude API key: price-list reading and product photo search. Without it, these features are off. */
  ANTHROPIC_API_KEY: z.string().optional(),
  /** The Python WhatsApp bot service (one Fetch number). Without it, orders wait in the outbox. */
  WHATSAPP_SERVICE_URL: z.string().optional(),
  /** Shared secret between the API and the WhatsApp service. */
  WHATSAPP_SECRET: z.string().optional(),
  /**
   * Green API (green-api.com) instance for the Fetch bot number. When both are set, the API talks to
   * Green API directly and the Python service is not used. Set them only on ONE server (one reader per instance).
   */
  GREEN_API_ID_INSTANCE: z.string().optional(),
  GREEN_API_TOKEN: z.string().optional(),
  /** The instance's apiUrl from the Green API console (for example https://7103.api.greenapi.com). */
  GREEN_API_URL: z.string().default("https://api.green-api.com"),
  /** Public address of the app, for links in WhatsApp messages. */
  APP_URL: z.string().default("https://fetch.64.176.175.97.nip.io"),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

function loadConfig() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment configuration:");
    for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  const env = parsed.data;
  return {
    ...env,
    isProd: env.NODE_ENV === "production",
    uploadDir: path.resolve(env.UPLOAD_DIR),
    webDist: env.WEB_DIST ? path.resolve(env.WEB_DIST) : null,
  };
}

export const config = loadConfig();
