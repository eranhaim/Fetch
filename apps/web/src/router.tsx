import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter } from "react-router";
import { AppShell } from "./components/AppShell.tsx";
import { GuestOnly, RequireAuth } from "./components/Guards.tsx";
import { LinkButton } from "./components/ui/Button.tsx";
import { EmptyState, FullScreenLoader } from "./components/ui/Feedback.tsx";
import { CartPage } from "./pages/CartPage.tsx";
import { CheckoutPage } from "./pages/CheckoutPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { OrderPage } from "./pages/OrderPage.tsx";
import { OrdersPage } from "./pages/OrdersPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { SupplierPage } from "./pages/SupplierPage.tsx";
import { SupplierEditPage } from "./pages/manage/SupplierEditPage.tsx";
import { SuppliersManagePage } from "./pages/manage/SuppliersManagePage.tsx";

// Less used pages load on demand.
const PriceListPage = lazy(() => import("./pages/manage/PriceListPage.tsx").then((m) => ({ default: m.PriceListPage })));
const InvoicesPage = lazy(() => import("./pages/InvoicesPage.tsx").then((m) => ({ default: m.InvoicesPage })));
const InsightsPage = lazy(() => import("./pages/InsightsPage.tsx").then((m) => ({ default: m.InsightsPage })));
const AdminApp = lazy(() => import("./admin/AdminApp.tsx").then((m) => ({ default: m.AdminApp })));

const suspense = (node: ReactNode) => <Suspense fallback={<FullScreenLoader />}>{node}</Suspense>;

function NotFound() {
  return <EmptyState emoji="🧭" title="העמוד לא נמצא" text="ייתכן שהקישור ישן." action={<LinkButton to="/">לדף הבית</LinkButton>} className="min-h-[60vh] justify-center" />;
}

export const router = createBrowserRouter([
  { path: "/login", element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: "/register", element: <GuestOnly><RegisterPage /></GuestOnly> },
  { path: "/admin/*", element: suspense(<AdminApp />) },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: "suppliers/:supplierId", element: <SupplierPage /> },
      { path: "search", element: <SearchPage /> },
      { path: "cart", element: <CartPage /> },
      { path: "checkout", element: <CheckoutPage /> },
      { path: "orders", element: <OrdersPage /> },
      { path: "orders/:orderId", element: <OrderPage /> },
      { path: "manage", element: <SuppliersManagePage /> },
      { path: "manage/suppliers/new", element: <SupplierEditPage /> },
      { path: "manage/suppliers/:supplierId", element: <SupplierEditPage /> },
      { path: "manage/pricelist", element: suspense(<PriceListPage />) },
      { path: "invoices", element: suspense(<InvoicesPage />) },
      { path: "insights", element: suspense(<InsightsPage />) },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
