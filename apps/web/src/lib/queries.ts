import type {
  Account,
  AccountUpdateInput,
  CatalogResponse,
  LoginInput,
  MeResponse,
  Order,
  OrderCreateInput,
  Product,
  ProductInput,
  RegisterInput,
  StatsResponse,
  Supplier,
  SupplierInput,
  SupplierOrderStatus,
} from "@fetch/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { useCart } from "./cart.ts";

export const queryKeys = {
  me: ["me"] as const,
  catalog: ["catalog"] as const,
  orders: ["orders"] as const,
  order: (id: string) => ["order", id] as const,
  stats: ["stats"] as const,
  system: ["system"] as const,
  trend: (months: number) => ["trend", months] as const,
  invoices: (month: string) => ["invoices", month] as const,
};

// ── Session ───────────────────────────────────────────────────────────

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api<MeResponse>("/auth/me"),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api<MeResponse>("/auth/login", { body: input }),
    onSuccess: (data) => {
      queryClient.clear();
      useCart.getState().clear();
      queryClient.setQueryData(queryKeys.me, data);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) => api<MeResponse>("/auth/register", { body: input }),
    onSuccess: (data) => {
      queryClient.clear();
      useCart.getState().clear();
      queryClient.setQueryData(queryKeys.me, data);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      useCart.getState().clear();
      queryClient.clear();
      window.location.assign("/login");
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountUpdateInput) => api<{ account: Account }>("/account", { method: "PATCH", body: input }),
    onSuccess: ({ account }) => {
      queryClient.setQueryData<MeResponse>(queryKeys.me, (old) => (old ? { ...old, account } : old));
    },
  });
}

// ── Catalog ───────────────────────────────────────────────────────────

export function useCatalog() {
  return useQuery({
    queryKey: queryKeys.catalog,
    queryFn: () => api<CatalogResponse>("/catalog"),
    // While web photo searches run, refresh to show the new photos.
    refetchInterval: (query) => (query.state.data?.products.some((p) => p.imageStatus === "searching") ? 6_000 : false),
  });
}

export function useSaveSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<SupplierInput> }) =>
      id
        ? api<{ supplier: Supplier }>(`/suppliers/${id}`, { method: "PATCH", body: input })
        : api<{ supplier: Supplier }>("/suppliers", { body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

export function useDeleteSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/suppliers/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

export function useSaveProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<ProductInput> }) =>
      id
        ? api<{ product: Product }>(`/products/${id}`, { method: "PATCH", body: input })
        : api<{ product: Product }>("/products", { body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

/** Favorite / hidden: optimistic update, so the heart reacts at once. */
export function useToggleProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Pick<Product, "favorite" | "hidden">> }) =>
      api<{ product: Product }>(`/products/${id}`, { method: "PATCH", body: patch }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.catalog });
      const previous = queryClient.getQueryData<CatalogResponse>(queryKeys.catalog);
      queryClient.setQueryData<CatalogResponse>(queryKeys.catalog, (old) =>
        old ? { ...old, products: old.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) } : old,
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.catalog, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/products/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
  });
}


// ── Orders ────────────────────────────────────────────────────────────

export function useOrders() {
  return useQuery({
    queryKey: queryKeys.orders,
    queryFn: () => api<{ orders: Order[] }>("/orders").then((r) => r.orders),
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.order(id ?? ""),
    queryFn: () => api<{ order: Order }>(`/orders/${id}`).then((r) => r.order),
    enabled: Boolean(id),
  });
}

export function useStats() {
  return useQuery({ queryKey: queryKeys.stats, queryFn: () => api<StatsResponse>("/stats") });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OrderCreateInput) => api<{ order: Order; duplicate: boolean }>("/orders", { body: input }),
    onSuccess: ({ order }) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
    },
  });
}

export function useUpdateSupplierOrderStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, supplierId, status }: { orderId: string; supplierId: string; status: SupplierOrderStatus }) =>
      api<{ order: Order }>(`/orders/${orderId}/suppliers/${supplierId}`, { method: "PATCH", body: { status } }),
    onSuccess: ({ order }) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
    },
  });
}

