import { Schema, model } from "mongoose";

/** A product in the personal catalog of one business, with its personal price (agorot). */
const productSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    category: { type: String, default: "" },
    unit: { type: String, default: "unit" },
    packSize: { type: Number, default: 1 },
    /** The quantity that one "+" adds (for example 50 cups). */
    step: { type: Number, default: 1 },
    price: { type: Number, required: true },
    priceIncludesVat: { type: Boolean, default: false },
    previousPrice: { type: Number, default: null },
    priceChangedAt: { type: Date, default: null },
    sku: { type: String, default: "" },
    notes: { type: String, default: "" },
    imageUrl: { type: String, default: "" },
    /** none | searching | found | failed (web photo search). */
    imageStatus: { type: String, default: "none" },
    /** Other photos found on the web, for "choose another photo". */
    imageCandidates: { type: [String], default: [] },
    emoji: { type: String, default: "" },
    favorite: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false },
    orderCount: { type: Number, default: 0 },
    lastOrderedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
productSchema.index({ accountId: 1, supplierId: 1 });

export const Product = model("Product", productSchema);
