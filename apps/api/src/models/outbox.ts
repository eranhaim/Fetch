import { Schema, model } from "mongoose";

/**
 * WhatsApp messages waiting for the Fetch bot. A worker sends them and retries failures.
 * Writing to the outbox in the same step as the order means no order is lost if the bot is down.
 */
const outboxSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, default: null },
    orderId: { type: Schema.Types.ObjectId, default: null },
    supplierId: { type: Schema.Types.ObjectId, default: null },
    /** order = the first order message; update / cancel = changes; reply = the bot's answer to a supplier. */
    kind: { type: String, enum: ["order", "update", "cancel", "reply", "code", "reminder", "discrepancy"], required: true },
    /** A poll under the message: approve = "מאשר / יש בעיה", ack = "קיבלתי / יש בעיה". */
    poll: { type: String, enum: ["", "approve", "ack"], default: "" },
    to: { type: String, required: true },
    text: { type: String, required: true },
    status: { type: String, enum: ["pending", "sending", "sent", "failed"], default: "pending" },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    messageId: { type: String, default: "" },
    lastError: { type: String, default: "" },
  },
  { timestamps: true },
);
outboxSchema.index({ status: 1, nextAttemptAt: 1 });

export const Outbox = model("Outbox", outboxSchema);
