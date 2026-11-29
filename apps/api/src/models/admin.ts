import { Schema, model } from "mongoose";

/** A platform admin (the Fetch team), separate from business users. */
const adminSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    createdBy: { type: String, default: "" },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const Admin = model("Admin", adminSchema);

const adminSessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    /** null = the root admin who signed in with ADMIN_PASSWORD. */
    adminId: { type: Schema.Types.ObjectId, ref: "Admin", default: null },
    name: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
adminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AdminSession = model("AdminSession", adminSessionSchema);

/** Every sensitive admin action (spec section 18). */
const auditLogSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, default: null },
    adminName: { type: String, required: true },
    action: { type: String, required: true },
    targetType: { type: String, default: "" },
    targetId: { type: String, default: "" },
    details: { type: String, default: "" },
    ip: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
export const AuditLog = model("AuditLog", auditLogSchema);
