import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";

export class HttpError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const notFound = (what = "הפריט") => new HttpError(404, `${what} לא נמצא`);

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

export function errorHandler(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ZodError) {
    const issues = error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return reply.status(400).send({ message: issues[0]?.message ?? "קלט לא תקין", issues });
  }
  if (error instanceof HttpError) {
    return reply.status(error.statusCode).send({ message: error.message });
  }
  if (isDuplicateKeyError(error)) {
    return reply.status(409).send({ message: "הפריט כבר קיים" });
  }
  const statusCode = (error as FastifyError).statusCode;
  if (statusCode && statusCode >= 400 && statusCode < 500) {
    const message = statusCode === 429 ? "יותר מדי ניסיונות. נסו שוב בעוד דקה." : error.message;
    return reply.status(statusCode).send({ message });
  }
  request.log.error(error);
  return reply.status(500).send({ message: "שגיאה בשרת. נסו שוב בעוד רגע." });
}
