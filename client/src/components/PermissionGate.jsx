import { Spin } from "antd";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.jsx";
import { useRBAC } from "../contexts/RBACContext.jsx";

/**
 * Wraps a page component and enforces permission checks.
 *
 * Props:
 *   routeKey  — the route key to check (e.g. "admin", "workflows")
 *   children  — the page element to render if access is granted
 *
 * Behaviour:
 *   - While auth or routes are loading → full-screen spinner
 *   - Not logged in → /login
 *   - Permission denied → /no-access
 */
export default function PermissionGate({ routeKey, children }) {
  const { user, loading: authLoading } = useAuth();
  const { hasPermission, loadingRoutes, routesReady } = useRBAC();

  if (authLoading || (loadingRoutes && !routesReady)) {
    return <Spin fullscreen tip="Loading…" />;
  }

  if (!user) return <Navigate to="/login" replace />;

  if (routesReady && !hasPermission(routeKey)) {
    return <Navigate to="/no-access" replace />;
  }

  return children;
}
