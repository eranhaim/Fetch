import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { connectDb, disconnectDb } from "./db.ts";
import { initPhotoQueue } from "./lib/photos.ts";
import { startOutboxWorker } from "./lib/whatsapp.ts";
import { startGreenInbox } from "./services/greenInbox.ts";

await connectDb(config.MONGODB_URI);
const app = await buildApp();
const stopWorker = startOutboxWorker(app.log);
const stopInbox = startGreenInbox(app.log);
await initPhotoQueue(app.log);

async function shutdown(signal: string) {
  app.log.info(`${signal} received, shutting down`);
  stopWorker();
  stopInbox();
  await app.close();
  await disconnectDb();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
