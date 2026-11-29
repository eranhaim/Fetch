import type { AdminContext } from "./lib/adminAuth.ts";
import type { AuthContext } from "./lib/auth.ts";

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthContext | null;
    admin: AdminContext | null;
  }
}
