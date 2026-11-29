import type { ApiErrorBody } from "@fetch/shared";

export class ApiError extends Error {
  status: number;
  issues: ApiErrorBody["issues"];

  constructor(status: number, message: string, issues?: ApiErrorBody["issues"]) {
    super(message);
    this.status = status;
    this.issues = issues;
  }
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

export async function api<T>(path: string, options: { method?: Method; body?: unknown } = {}): Promise<T> {
  const { method = options.body === undefined ? "GET" : "POST", body } = options;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "אין חיבור לשרת. בדקו את החיבור לאינטרנט.");
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (ApiErrorBody & T) | null;
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? "משהו השתבש. נסו שוב.", data?.issues);
  }
  return data as T;
}

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/uploads", { method: "POST", body: form, credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as { url?: string; message?: string } | null;
  if (!response.ok || !data?.url) throw new ApiError(response.status, data?.message ?? "העלאת התמונה נכשלה");
  return data.url;
}

/** Field errors from a 400 response: { "name": "נא להזין שם" } */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.issues) return {};
  return Object.fromEntries(error.issues.map((i) => [i.path, i.message]));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "משהו השתבש. נסו שוב.";
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
