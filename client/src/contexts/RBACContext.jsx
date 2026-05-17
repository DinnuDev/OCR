import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { getRoutes } from "../services/adminService.js";

const RBACContext = createContext(null);

/**
 * Provides role-based access state for the entire app.
 * - Reads the user's roles + permissions from AuthContext (populated by /auth/me).
 * - Fetches the allowed route list from the API whenever the active role changes.
 * - Persists the chosen active role to localStorage so it survives page refresh.
 */
export function RBACProvider({ children }) {
  const { user, token } = useAuth();

  const userRoles = useMemo(() => user?.roles ?? [], [user]);

  // Restore the last chosen role from localStorage, falling back to the
  // highest-priority role in the user's list.
  const [activeRole, setActiveRoleState] = useState(() => {
    const stored = localStorage.getItem("rbac_active_role");
    return stored || null;
  });

  const [allowedRoutes, setAllowedRoutes] = useState([]);
  const [loadingRoutes, setLoadingRoutes] = useState(false);
  const [routesReady, setRoutesReady] = useState(false);

  // Effective active role: prefer saved choice, fall back to admin > first role
  const effectiveRole =
    activeRole && userRoles.includes(activeRole)
      ? activeRole
      : userRoles.includes("admin")
      ? "admin"
      : userRoles[0] ?? "user";

  const fetchRoutes = useCallback(
    async (role) => {
      if (!token) return;
      setLoadingRoutes(true);
      try {
        const routes = await getRoutes(token, role);
        setAllowedRoutes(routes);
      } catch {
        setAllowedRoutes([]);
      } finally {
        setLoadingRoutes(false);
        setRoutesReady(true);
      }
    },
    [token]
  );

  // Re-fetch whenever the user or effective role changes
  useEffect(() => {
    if (user && token) {
      fetchRoutes(effectiveRole);
    } else {
      setAllowedRoutes([]);
      setRoutesReady(false);
      // Clear persisted role when user logs out
      localStorage.removeItem("rbac_active_role");
      setActiveRoleState(null);
    }
  }, [user, token, effectiveRole, fetchRoutes]);

  const switchRole = useCallback(
    (role) => {
      if (!userRoles.includes(role)) return;
      setActiveRoleState(role);
      localStorage.setItem("rbac_active_role", role);
    },
    [userRoles]
  );

  /**
   * Returns true if the user may access the given route key.
   * Admins always return true. Returns true while routes are still loading
   * (optimistic) to avoid flash-of-no-access on page refresh.
   */
  const hasPermission = useCallback(
    (routeKey) => {
      if (!routesReady) return true; // optimistic while loading
      if (effectiveRole === "admin") return true;
      return allowedRoutes.some((r) => r.key === routeKey);
    },
    [effectiveRole, allowedRoutes, routesReady]
  );

  return (
    <RBACContext.Provider
      value={{
        activeRole: effectiveRole,
        roles: userRoles,
        allowedRoutes,
        loadingRoutes,
        routesReady,
        switchRole,
        hasPermission,
      }}
    >
      {children}
    </RBACContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRBAC() {
  const ctx = useContext(RBACContext);
  if (!ctx) throw new Error("useRBAC must be used inside <RBACProvider>");
  return ctx;
}
