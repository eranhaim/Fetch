import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { ApiError } from "../lib/api.ts";
import { useMe } from "../lib/queries.ts";
import { Button } from "./ui/Button.tsx";
import { EmptyState, FullScreenLoader } from "./ui/Feedback.tsx";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending, error, refetch } = useMe();
  const location = useLocation();
  if (isPending) return <FullScreenLoader />;
  if (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
    }
    return (
      <EmptyState
        emoji="📡"
        title="אין חיבור לשרת"
        text={error.message}
        action={<Button onClick={() => void refetch()}>נסו שוב</Button>}
        className="min-h-dvh justify-center"
      />
    );
  }
  return data ? <>{children}</> : null;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { data, isPending } = useMe();
  if (isPending) return <FullScreenLoader />;
  if (data) return <Navigate to="/" replace />;
  return <>{children}</>;
}
