import { Schema, model } from "mongoose";

/** A supplier of one business. Money is in agorot. */
const supplierSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: "other" },
    contactName: { type: String, default: "" },
    whatsappPhone: { type: String, default: "" },
    phone: { type: String, default: "" },
    minOrder: { type: Number, default: 0 },
    deliveryDays: { type: [Number], default: [] },
    orderCutoffTime: { type: String, default: "" },
    deliveryFee: { type: Number, default: 0 },
    paymentTerms: { type: String, default: "" },
    orderNotes: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    coverUrl: { type: String, default: "" },
    /** Soft delete: old orders keep their link to the supplier. */
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
supplierSchema.index({ accountId: 1, archivedAt: 1, name: 1 });

export const Supplier = model("Supplier", supplierSchema);
