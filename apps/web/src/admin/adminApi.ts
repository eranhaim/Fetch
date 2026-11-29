import type {
  Account,
  AdminBusinessCreateInput,
  AdminBusinessRow,
  AdminBusinessUpdateInput,
  AdminCreateInput,
  AdminMe,
  AdminOverview,
  AdminUser,
  AuditEntry,
  Order,
  Supplier,
} from "@fetch/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api.ts";

export const adminKeys = {
  me: ["admin", "me"] as const,
  overview: ["admin", "overview"] as const,
  businesses: ["admin", "businesses"] as const,
  business: (id: string) => ["admin", "business", id] as const,
  admins: ["admin", "admins"] as const,
  audit: ["admin", "audit"] as const,
};

export interface AdminBusinessDetail {
  business: Account & { status: "active" | "suspended"; products: number };
  owner: { id: string; name: string; email: string; phone: string; lastLoginAt: string | null } | null;
  suppliers: Pick<Supplier, "id" | "name" | "category" | "logoUrl" | "whatsappPhone">[];
  orders: (Pick<Order, "id" | "number" | "createdAt" | "total"> & { supplierOrders: Pick<Order["supplierOrders"][number], "supplierName" | "status">[] })[];
}

export const useAdminMe = () => useQuery({ queryKey: adminKeys.me, queryFn: () => api<AdminMe>("/admin/me"), retry: false });
export const useAdminOverview = () => useQuery({ queryKey: adminKeys.overview, queryFn: () => api<AdminOverview>("/admin/overview") });
export const useAdminBusinesses = () =>
  useQuery({ queryKey: adminKeys.businesses, queryFn: () => api<{ businesses: AdminBusinessRow[] }>("/admin/businesses").then((r) => r.businesses) });
export const useAdminBusiness = (id: string) => useQuery({ queryKey: adminKeys.business(id), queryFn: () => api<AdminBusinessDetail>(`/admin/businesses/${id}`) });
export const useAdmins = () => useQuery({ queryKey: adminKeys.admins, queryFn: () => api<{ admins: AdminUser[] }>("/admin/admins").then((r) => r.admins) });
export const useAudit = () => useQuery({ queryKey: adminKeys.audit, queryFn: () => api<{ entries: AuditEntry[] }>("/admin/audit").then((r) => r.entries) });

export function useAdminLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api<AdminMe>("/admin/login", { body: input }),
    onSuccess: (me) => queryClient.setQueryData(adminKeys.me, me),
  });
}

export function useAdminLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/admin/logout", { method: "POST" }),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: ["admin"] });
      window.location.assign("/admin");
    },
  });
}

/** Any admin mutation: refreshes the admin data afterwards. */
function useAdminMutation<I, O>(fn: (input: I) => Promise<O>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin"] }) });
}

export const useCreateBusiness = () => useAdminMutation((input: AdminBusinessCreateInput) => api<{ business: Account }>("/admin/businesses", { body: input }));
export const useUpdateBusiness = () =>
  useAdminMutation(({ id, input }: { id: string; input: AdminBusinessUpdateInput }) => api<{ business: Account }>(`/admin/businesses/${id}`, { method: "PATCH", body: input }));
export const useSetBusinessPassword = () =>
  useAdminMutation(({ id, password }: { id: string; password: string }) => api<{ ok: true }>(`/admin/businesses/${id}/password`, { body: { password } }));
export const useCreateAdmin = () => useAdminMutation((input: AdminCreateInput) => api<{ admin: AdminUser }>("/admin/admins", { body: input }));
export const useDeleteAdmin = () => useAdminMutation((id: string) => api<void>(`/admin/admins/${id}`, { method: "DELETE" }));

export async function impersonate(id: string): Promise<void> {
  await api<{ ok: true }>(`/admin/businesses/${id}/impersonate`, { method: "POST" });
  // Full reload: the business app starts fresh with the new session.
  window.location.assign("/");
}

export async function adminUploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/admin/uploads", { method: "POST", body: form, credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as { url?: string; message?: string } | null;
  if (!response.ok || !data?.url) throw new ApiError(response.status, data?.message ?? "העלאת התמונה נכשלה");
  return data.url;
}
