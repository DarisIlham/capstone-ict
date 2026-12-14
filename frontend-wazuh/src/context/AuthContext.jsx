import { createContext, useState, useEffect, useCallback } from "react";
import { API_BASE_URL } from "../config/Api";

function msUntilWibMidnight() {
  const now = Date.now();
  const zoned = new Date(now + (7 * 60 + new Date().getTimezoneOffset()) * 60000);
  const nextMidnight = new Date(zoned);
  nextMidnight.setHours(24, 0, 0, 0);
  return Math.max(1000, nextMidnight.getTime() - zoned.getTime());
}

const AuthContext = createContext();

export { AuthContext };

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore authentication from the HttpOnly session cookie.
  useEffect(() => {
    let active = true;
    try {
      localStorage.removeItem("token");
      sessionStorage.removeItem("token");
      localStorage.removeItem("user");
      sessionStorage.removeItem("user");
    } catch {
      // abaikan
    }

    const restoreSession = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/session`, { credentials: "include" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.user) throw new Error("Session unavailable");
        if (active) {
          setIsAuthenticated(true);
          setUser(data.user);
          setSessionExpiresAt(Number(data.expiresAt) || null);
        }
      } catch {
        if (active) {
          setIsAuthenticated(false);
          setUser(null);
          setSessionExpiresAt(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void restoreSession();
    return () => { active = false; };
  }, []);

  const login = (userData, expiresAt) => {
    try {
      localStorage.removeItem("token");
      sessionStorage.removeItem("token");
      localStorage.removeItem("user");
      sessionStorage.removeItem("user");
    } catch {
      // abaikan
    }
    setIsAuthenticated(true);
    setUser(userData);
    setSessionExpiresAt(Number(expiresAt) || null);
  };

  const logout = useCallback(() => {
    try {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("user");
    } catch {
      // abaikan
    }
    setIsAuthenticated(false);
    setUser(null);
    setSessionExpiresAt(null);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const expiresIn = sessionExpiresAt ? sessionExpiresAt - Date.now() : Infinity;
    const delay = Math.max(0, Math.min(expiresIn, msUntilWibMidnight()));
    const timer = setTimeout(logout, delay);
    return () => clearTimeout(timer);
  }, [isAuthenticated, sessionExpiresAt, logout]);

  return (
    <AuthContext.Provider value={{ isAuthenticated, user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};


