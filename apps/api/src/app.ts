import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { config } from "./config.ts";
import { isDbConnected } from "./db.ts";
import { requireAuth } from "./lib/auth.ts";
import { errorHandler } from "./lib/errors.ts";
import { accountRoutes } from "./routes/account.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { orderRoutes } from "./routes/orders.ts";
import { productRoutes } from "./routes/products.ts";
import { statsRoutes } from "./routes/stats.ts";
import { supplierRoutes } from "./routes/suppliers.ts";
import { uploadRoutes } from "./routes/uploads.ts";
import { invoiceRoutes } from "./routes/invoices.ts";
import { priceListRoutes } from "./routes/pricelist.ts";
import { whatsappRoutes } from "./routes/whatsapp.ts";
import { teamRoutes } from "./routes/team.ts";

export async function buildApp() {
  const app = Fastify({
    logger: config.isProd
      ? { level: "info" }
      : { level: "info", transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } } },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 5 * 1024 * 1024,
  });

  app.decorateRequest("auth", null);
  app.decorateRequest("admin", null);
  app.setErrorHandler(errorHandler);

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        scriptSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-origin" },
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

  await mkdir(config.uploadDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: config.uploadDir,
    prefix: "/uploads/",
    maxAge: "30d",
    immutable: true,
  });

  app.get("/api/health", async () => ({ ok: true, db: isDbConnected() }));

  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(whatsappRoutes);
  await app.register(async (protectedApp) => {
    protectedApp.addHook("preHandler", requireAuth);
    await protectedApp.register(accountRoutes);
    await protectedApp.register(catalogRoutes);
    await protectedApp.register(supplierRoutes);
    await protectedApp.register(productRoutes);
    await protectedApp.register(orderRoutes);
    await protectedApp.register(statsRoutes);
    await protectedApp.register(uploadRoutes);
    await protectedApp.register(priceListRoutes);
    await protectedApp.register(invoiceRoutes);
    await protectedApp.register(teamRoutes);
  });

  // Production: serve the built web app, with SPA fallback to index.html.
  const webDist = config.webDist;
  if (webDist && existsSync(path.join(webDist, "index.html"))) {
    await app.register(fastifyStatic, { root: webDist, prefix: "/", decorateReply: false, wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/api/") || request.url.startsWith("/uploads/")) {
        return reply.status(404).send({ message: "לא נמצא" });
      }
      return reply.type("text/html").sendFile("index.html", webDist, { maxAge: 0, immutable: false });
    });
  } else {
    app.setNotFoundHandler((_request, reply) => reply.status(404).send({ message: "לא נמצא" }));
  }

  return app;
}
