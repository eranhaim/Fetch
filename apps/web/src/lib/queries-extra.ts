import type { Invoice, Order, PriceListApplyInput, PriceListPreview, PriceListResult, Product, SystemStatus, TrendResponse } from "@fetch/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api.ts";
import { queryKeys, useMe } from "./queries.ts";

async function postForm<T>(path: string, form: FormData, fallback: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method: "POST", body: form, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "אין חיבור לשרת. בדקו את החיבור לאינטרנט.");
  }
  const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !data) throw new ApiError(response.status, data?.message ?? fallback);
  return data;
}

// ── Team mode, system ─────────────────────────────────────────────────

/** True when a Fetch admin entered this account: suppliers and details can be edited. */
export function useIsTeam(): boolean {
  return Boolean(useMe().data?.managedBy);
}

export function useSystemStatus() {
  return useQuery({ queryKey: queryKeys.system, queryFn: () => api<SystemStatus>("/system/status"), staleTime: 30_000, refetchInterval: 60_000 });
}

// ── Price list ────────────────────────────────────────────────────────

export function parsePriceList(file: File, targetSupplierId: string): Promise<PriceListPreview> {
  const form = new FormData();
  if (targetSupplierId) form.append("targetSupplierId", targetSupplierId);
  form.append("file", file);
  return postForm<PriceListPreview>("/pricelist/parse", form, "קריאת הקובץ נכשלה");
}

export function useApplyPriceList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PriceListApplyInput) => api<PriceListResult>("/pricelist/apply", { body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

// ── Product photos ────────────────────────────────────────────────────

export function useFindMissingPhotos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ queued: number }>("/products/photos/find-missing", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

export function useSearchPhotos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => api<{ candidates: string[] }>(`/products/${productId}/photos/search`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

export function useSetPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, url }: { productId: string; url: string }) => api<{ product: Product }>(`/products/${productId}/photo`, { body: { url } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

// ── Order changes ─────────────────────────────────────────────────────

function useOrderMutation<I>(fn: (input: I) => Promise<{ order: Order }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: ({ order }) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
    },
  });
}

export const useChangeOrderItems = () =>
  useOrderMutation(({ orderId, supplierId, items }: { orderId: string; supplierId: string; items: { productId: string; quantity: number }[] }) =>
    api<{ order: Order }>(`/orders/${orderId}/suppliers/${supplierId}/items`, { method: "PATCH", body: { items } }),
  );

export const useCancelOrder = () =>
  useOrderMutation(({ orderId, supplierId }: { orderId: string; supplierId?: string }) =>
    api<{ order: Order }>(supplierId ? `/orders/${orderId}/suppliers/${supplierId}/cancel` : `/orders/${orderId}/cancel`, { method: "POST" }),
  );

export const useRetrySend = () =>
  useOrderMutation(({ orderId, supplierId }: { orderId: string; supplierId: string }) =>
    api<{ order: Order }>(`/orders/${orderId}/suppliers/${supplierId}/retry`, { method: "POST" }),
  );

// ── Trend ─────────────────────────────────────────────────────────────

export function useTrend(months: number) {
  return useQuery({ queryKey: queryKeys.trend(months), queryFn: () => api<TrendResponse>(`/stats/trend?months=${months}`) });
}

// ── Invoices ──────────────────────────────────────────────────────────

export function useInvoices(month: string) {
  return useQuery({
    queryKey: ["invoices", month],
    queryFn: () => api<{ invoices: Invoice[] }>(`/invoices?month=${month}`).then((r) => r.invoices),
    // While Claude checks invoices against orders, refresh to show the result.
    refetchInterval: (query) => (query.state.data?.some((i) => i.check?.status === "pending") ? 5_000 : false),
  });
}

export function useRecheckInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ invoice: Invoice }>(`/invoices/${id}/check`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invoices"] }),
  });
}

export function uploadInvoice(file: File, fields: { month: string; supplierId: string }): Promise<{ invoice: Invoice }> {
  const form = new FormData();
  form.append("month", fields.month);
  form.append("supplierId", fields.supplierId);
  form.append("file", file);
  return postForm<{ invoice: Invoice }>("/invoices", form, "העלאת החשבונית נכשלה");
}

export function useUpdateInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { supplierId?: string; month?: string; note?: string } }) =>
      api<{ invoice: Invoice }>(`/invoices/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invoices"] }),
  });
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/invoices/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invoices"] }),
  });
}

// ── Employees ─────────────────────────────────────────────────────────

export interface TeamUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "owner" | "member" | "admin";
  lastLoginAt: string | null;
}

export function useTeam() {
  return useQuery({ queryKey: ["team"], queryFn: () => api<{ users: TeamUser[] }>("/team").then((r) => r.users) });
}

export function useAddEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; phone: string; email: string; password: string }) => api<{ user: TeamUser }>("/team", { body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team"] }),
  });
}

export function useRemoveEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/team/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team"] }),
  });
}

export const useDecideOrder = () =>
  useOrderMutation(({ orderId, approve }: { orderId: string; approve: boolean }) => api<{ order: Order }>(`/orders/${orderId}/approval`, { body: { approve } }));
