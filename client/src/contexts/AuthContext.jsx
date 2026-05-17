import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { clearSession } from "../utils/crypto";
import { getCurrentUser, logout as apiLogout } from "../services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => sessionStorage.getItem("auth_token"));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const stored = sessionStorage.getItem("auth_token");
      if (!stored) {
        setLoading(false);
        return;
      }
      try {
        const me = await getCurrentUser(stored);
        setUser(me);
        setToken(stored);
      } catch {
        sessionStorage.removeItem("auth_token");
        setToken(null);
      } finally {
        setLoading(false);
      }
    };
    checkAuth();
  }, []); 

  const signIn = useCallback(async (accessToken) => {
    sessionStorage.setItem("auth_token", accessToken);
    setToken(accessToken);
    try {
      const me = await getCurrentUser(accessToken);
      setUser(me);
    } catch {
      // Ignore user fetch errors during sign-in
    }
  }, []);

  const signOut = useCallback(async () => {
    await apiLogout().catch(() => {});
    clearSession();
    sessionStorage.removeItem("auth_token");
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const stored = sessionStorage.getItem("auth_token");
    if (!stored) return;
    try {
      const me = await getCurrentUser(stored);
      setUser(me);
    } catch {
      // Ignore user refresh errors
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, signIn, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
