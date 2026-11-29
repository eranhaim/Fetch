import { Types } from "mongoose";

const HIDDEN_FIELDS = new Set(["__v", "passwordHash", "accountId", "archivedAt", "tokenHash"]);

/**
 * Converts a lean MongoDB document to the client shape:
 * `_id` → `id`, ObjectId → string, Date → ISO string, and removes internal fields.
 */
export function toClient<T = unknown>(value: unknown): T {
  return convert(value) as T;
}

function convert(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(convert);
  if (value instanceof Types.ObjectId) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(value)) {
      if (HIDDEN_FIELDS.has(key)) continue;
      out[key === "_id" ? "id" : key] = convert(field);
    }
    return out;
  }
  return value;
}
