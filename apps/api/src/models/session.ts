import { Schema, model } from "mongoose";

/**
 * A login session. The cookie holds a random token; the database holds only its SHA-256 hash.
 * MongoDB deletes a session automatically when it expires (TTL index).
 */
const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String, default: "" },
    ip: { type: String, default: "" },
    /** The name of the Fetch admin who entered this account, or null for the owner. */
    impersonatedBy: { type: String, default: null },
  },
  { timestamps: true },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = model("Session", sessionSchema);
