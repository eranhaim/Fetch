import type {
  BusinessType,
  SupplierCategoryId,
  SupplierOrderStatus,
  UnitId,
} from "./constants.ts";

/** The shapes that the API sends to the client. Money is in agorot. Dates are ISO strings. */

export interface Account {
  id: string;
  businessName: string;
  ownerName: string;
  businessType: BusinessType;
  phone: string;
  email: string;
  deliveryAddress: string;
  taxId: string;
  logoUrl: string;
  vatRate: number;
  createdAt: string;
}

// ── Platform admin ──

export interface AdminMe {
  name: string;
  isRoot: boolean;
}

export interface AdminBusinessRow extends Account {
  status: "active" | "suspended";
  suppliers: number;
  products: number;
  orders: number;
  ordersTotal: number;
  lastOrderAt: string | null;
  lastLoginAt: string | null;
}

export interface AdminOverview {
  businesses: number;
  activeBusinesses: number;
  ordersThisMonth: number;
  totalThisMonth: number;
  ordersAllTime: number;
  pendingSends: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  createdBy: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  adminName: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export type UserRole = "owner" | "member" | "admin";

export interface User {
  id: string;
  accountId: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
}

export interface MeResponse {
  user: User;
  account: Account;
  /** Set when a Fetch admin entered this account (full editing rights). */
  managedBy: string | null;
}

export interface Supplier {
  id: string;
  name: string;
  category: SupplierCategoryId;
  contactName: string;
  whatsappPhone: string;
  phone: string;
  minOrder: number;
  deliveryDays: number[];
  orderCutoffTime: string;
  deliveryFee: number;
  paymentTerms: string;
  orderNotes: string;
  logoUrl: string;
  coverUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  supplierId: string;
  name: string;
  description: string;
  category: string;
  unit: UnitId;
  packSize: number;
  step: number;
  price: number;
  priceIncludesVat: boolean;
  previousPrice: number | null;
  priceChangedAt: string | null;
  sku: string;
  notes: string;
  imageUrl: string;
  emoji: string;
  favorite: boolean;
  hidden: boolean;
  orderCount: number;
  lastOrderedAt: string | null;
  imageStatus: ImageStatus;
  imageCandidates: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CatalogResponse {
  suppliers: Supplier[];
  products: Product[];
}

export interface OrderItem {
  productId: string;
  name: string;
  unit: UnitId;
  packSize: number;
  sku: string;
  category: string;
  imageUrl: string;
  emoji: string;
  unitPrice: number;
  priceIncludesVat: boolean;
  quantity: number;
  lineTotal: number;
}

export interface StatusEvent {
  status: SupplierOrderStatus;
  at: string;
  note?: string;
}

export interface SupplierOrder {
  supplierId: string;
  supplierName: string;
  supplierCategory: SupplierCategoryId;
  supplierLogoUrl: string;
  whatsappPhone: string;
  minOrder: number;
  items: OrderItem[];
  itemsNet: number;
  deliveryFee: number;
  net: number;
  vat: number;
  total: number;
  requestedDeliveryDate: string;
  notes: string;
  status: SupplierOrderStatus;
  statusHistory: StatusEvent[];
  messageText: string;
  sentAt: string | null;
  /** Since when the bot waits for the supplier's answer. */
  waitingSince?: string | null;
  reminderSentAt?: string | null;
  /** Set when the supplier did not answer after the reminder: the owner is alerted. */
  alertAt?: string | null;
  /** The chat between the bot and the supplier about this part. */
  conversation?: { from: "supplier" | "bot"; text: string; at: string }[];
  /** What the bot understood from the supplier (shown to the owner). */
  issueSummary?: string;
}

export interface Order {
  id: string;
  number: number;
  /** Orders by employees wait for the owner. */
  approval?: { required: boolean; status: "pending" | "approved" | "rejected"; requestedBy: string; at: string | null };
  businessName: string;
  deliveryAddress: string;
  generalNotes: string;
  vatRate: number;
  supplierOrders: SupplierOrder[];
  itemCount: number;
  net: number;
  vat: number;
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatsResponse {
  month: { key: string; total: number; net: number; orders: number };
  lastMonth: { key: string; total: number; net: number; orders: number };
  bySupplier: { supplierId: string; name: string; category: SupplierCategoryId; total: number }[];
}

export interface ImportResult {
  suppliersCreated: number;
  productsCreated: number;
  productsUpdated: number;
  skipped: { row: number; reason: string }[];
}

export interface ApiErrorBody {
  message: string;
  issues?: { path: string; message: string }[];
}

export type ImageStatus = "none" | "searching" | "found" | "failed";

export interface PriceListChange {
  key: string;
  kind: "new" | "price" | "same" | "unknown_supplier";
  productId?: string;
  supplierId?: string;
  supplierName: string;
  name: string;
  oldPrice?: number;
  price: number;
  priceIncludesVat: boolean;
  unit?: string;
  packSize?: number;
  sku?: string;
  category?: string;
}

export interface PriceListPreview {
  fileName: string;
  rowsRead: number;
  changes: PriceListChange[];
  /** Products in the catalog (of the suppliers in the file) that the file does not have. */
  missing: { productId: string; supplierId: string; supplierName: string; name: string; price: number }[];
}

export interface PriceListResult {
  created: number;
  updated: number;
  deleted: number;
  suppliersCreated: number;
}

export interface InvoiceCheck {
  status: "pending" | "ok" | "mismatch" | "no_order" | "failed" | "skipped";
  orderId?: string | null;
  orderNumber?: number | null;
  summary?: string;
  discrepancies?: { product: string; issue: string }[];
  checkedAt?: string | null;
}

export interface Invoice {
  id: string;
  supplierId: string | null;
  month: string;
  note: string;
  mime: string;
  createdAt: string;
  check?: InvoiceCheck;
}

export interface TrendPoint {
  key: string;
  label: string;
  total: number;
  net: number;
  orders: number;
  bySupplier: Record<string, number>;
}

export interface TrendResponse {
  months: number;
  points: TrendPoint[];
  suppliers: { supplierId: string; name: string; category: string; total: number; previousTotal: number }[];
  total: number;
  previousTotal: number;
  orders: number;
}

export interface SystemStatus {
  whatsapp: "connected" | "disconnected" | "qr" | "unavailable";
}
