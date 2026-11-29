import { Schema, model } from "mongoose";

const userSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["owner", "member", "admin"], default: "owner" },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const User = model("User", userSchema);
