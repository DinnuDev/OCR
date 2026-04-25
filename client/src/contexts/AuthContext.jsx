import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { clearSession } from "../utils/crypto";
import { getCurrentUser, logout as apiLogout } from "../services/authService";

const AuthContext = createContext(null);

/**
 * AuthProvider — wraps the entire app and exposes authentication state.
 *
 * State:
 *   user    — { username, mfa_enabled } or null
 *   token   — access token string or null
 *   loading — true while verifying a stored token on first render
 *
 * Actions:
 *   signIn(accessToken)  — persist token, load user profile
 *   signOut()            — clear token + ECDH session
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => sessionStorage.getItem("auth_token"));
  const [loading, setLoading] = useState(true);

  // On mount: verify any token already stored from a previous page load
  useEffect(() => {
    const stored = sessionStorage.getItem("auth_token");
    if (!stored) {
      setLoading(false);
      return;
    }
    getCurrentUser(stored)
      .then((me) => {
        setUser(me);
        setToken(stored);
      })
      .catch(() => {
        sessionStorage.removeItem("auth_token");
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, []); // run once on mount

  /** Store an access token and fetch the user profile. */
  const signIn = useCallback(async (accessToken) => {
    sessionStorage.setItem("auth_token", accessToken);
    setToken(accessToken);
    try {
      const me = await getCurrentUser(accessToken);
      setUser(me);
    } catch {
      // profile fetch failed — token still valid, user can retry
    }
  }, []);

  /** Clear the session completely. */
  const signOut = useCallback(async () => {
    await apiLogout().catch(() => {});
    clearSession();
    sessionStorage.removeItem("auth_token");
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
