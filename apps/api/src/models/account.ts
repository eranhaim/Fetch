import { DEFAULT_VAT_RATE } from "@fetch/shared";
import { Schema, model } from "mongoose";

/** One business (tenant). Every other record belongs to one account. */
const accountSchema = new Schema(
  {
    businessName: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    businessType: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    deliveryAddress: { type: String, required: true },
    taxId: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    vatRate: { type: Number, default: DEFAULT_VAT_RATE },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
  },
  { timestamps: true },
);

export const Account = model("Account", accountSchema);
