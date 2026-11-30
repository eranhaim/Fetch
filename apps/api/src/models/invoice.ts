import { Schema, model } from "mongoose";

/** A photo or PDF of a supplier invoice ("החשבוניות שלי"). Files are private: served only to the account. */
const invoiceSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", default: null },
    /** "YYYY-MM", for the monthly export to the accountant. */
    month: { type: String, required: true },
    note: { type: String, default: "" },
    /** Path relative to the private upload folder. */
    fileKey: { type: String, required: true },
    mime: { type: String, required: true },
  },
  { timestamps: true },
);
invoiceSchema.index({ accountId: 1, month: -1, createdAt: -1 });

export const Invoice = model("Invoice", invoiceSchema);
