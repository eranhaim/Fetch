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
}

export interface Order {
  id: string;
  number: number;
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
