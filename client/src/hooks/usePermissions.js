import { useRBAC } from "../contexts/RBACContext.jsx";

/**
 * Convenience hook that surfaces the most common permission checks.
 *
 * Usage:
 *   const { isAdmin, hasRole, canAccess } = usePermissions();
 *   if (!canAccess("admin")) return <NoAccess />;
 */
export function usePermissions() {
  const { activeRole, roles, hasPermission } = useRBAC();

  return {
    /** True if the user has the "admin" role. */
    isAdmin: roles.includes("admin"),

    /** True if the user currently has the given role active. */
    activeRole,

    /** All roles assigned to this user. */
    roles,

    /** Check if the user holds a specific role (regardless of which is active). */
    hasRole: (role) => roles.includes(role),

    /** Check if the user may navigate to a route identified by routeKey. */
    canAccess: hasPermission,

    /** Alias for canAccess — matches the "hasPermission" name used in docs. */
    hasPermission,
  };
}
