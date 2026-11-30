import { Schema, model } from "mongoose";

/** Photos found on the web, by normalized product name, shared by all accounts (saves searches). */
const imageCacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    imageUrl: { type: String, default: "" },
    candidates: { type: [String], default: [] },
  },
  { timestamps: true },
);

export const ImageCache = model("ImageCache", imageCacheSchema);
