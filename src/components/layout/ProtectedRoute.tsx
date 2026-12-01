import { type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";

interface ProtectedRouteProps {
  children: ReactNode;
}

/**
 * Route guard that protects all private application routes.
 * 1. While auth state is initializing: renders a minimal spinner, preventing dashboard flashing.
 * 2. When unauthenticated or device is locked: redirects seamlessly to dedicated `/unlock` route,
 *    preserving the requested destination in location.state.from so the user returns exactly
 *    where they intended after unlocking.
 * 3. When authenticated: renders protected child pages normally.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isInitialized, isAuthenticated } = useAuth();
  const location = useLocation();

  // Prevent dashboard or route flashing during session hydration
  if (!isInitialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  // Gated: Redirect to dedicated /unlock route while preserving intended destination
  if (!isAuthenticated) {
    return <Navigate to="/unlock" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
