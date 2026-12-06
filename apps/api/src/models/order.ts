import { Schema, model } from "mongoose";

/**
 * An order keeps a copy (snapshot) of every name and price at order time,
 * so later catalog changes do not change old orders (spec section 13).
 */
const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    unit: { type: String, required: true },
    packSize: { type: Number, default: 1 },
    sku: { type: String, default: "" },
    category: { type: String, default: "" },
    imageUrl: { type: String, default: "" },
    emoji: { type: String, default: "" },
    unitPrice: { type: Number, required: true },
    priceIncludesVat: { type: Boolean, default: false },
    quantity: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
  },
  { _id: false },
);

const statusEventSchema = new Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, default: null },
    note: { type: String, default: "" },
  },
  { _id: false },
);

/** The part of an order that goes to one supplier. */
const supplierOrderSchema = new Schema(
  {
    supplierId: { type: Schema.Types.ObjectId, required: true },
    supplierName: { type: String, required: true },
    supplierCategory: { type: String, default: "other" },
    supplierLogoUrl: { type: String, default: "" },
    whatsappPhone: { type: String, default: "" },
    minOrder: { type: Number, default: 0 },
    items: { type: [orderItemSchema], default: [] },
    itemsNet: { type: Number, required: true },
    deliveryFee: { type: Number, default: 0 },
    net: { type: Number, required: true },
    vat: { type: Number, required: true },
    total: { type: Number, required: true },
    requestedDeliveryDate: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: { type: String, default: "pending_send" },
    statusHistory: { type: [statusEventSchema], default: [] },
    messageText: { type: String, default: "" },
    sentAt: { type: Date, default: null },
    sendAttempts: { type: Number, default: 0 },
    /** WhatsApp message ids sent for this part (to match the supplier's quoted replies). */
    messageIds: { type: [String], default: [] },
    /** Since when the bot waits for the supplier (approval or cancel receipt). */
    waitingSince: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    /** The supplier did not answer after the reminder: the owner sees an alert. */
    alertAt: { type: Date, default: null },
    /** The chat between the bot and the supplier about this part (Claude answers the supplier). */
    conversation: { type: [{ from: { type: String, enum: ["supplier", "bot"] }, text: String, at: Date, _id: false }], default: [] },
    /** What the bot understood from the supplier, for the owner. */
    issueSummary: { type: String, default: "" },
    lastError: { type: String, default: "" },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    number: { type: Number, required: true },
    idempotencyKey: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessName: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    generalNotes: { type: String, default: "" },
    /** Orders by employees wait for the owner's approval before the bot sends them. */
    approval: {
      required: { type: Boolean, default: false },
      status: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
      requestedBy: { type: String, default: "" },
      at: { type: Date, default: null },
    },
    vatRate: { type: Number, required: true },
    supplierOrders: { type: [supplierOrderSchema], default: [] },
    itemCount: { type: Number, required: true },
    net: { type: Number, required: true },
    vat: { type: Number, required: true },
    total: { type: Number, required: true },
  },
  { timestamps: true },
);
orderSchema.index({ accountId: 1, idempotencyKey: 1 }, { unique: true });
orderSchema.index({ accountId: 1, number: 1 }, { unique: true });
orderSchema.index({ accountId: 1, createdAt: -1 });

export const Order = model("Order", orderSchema);
