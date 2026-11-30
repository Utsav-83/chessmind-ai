"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { components } from "../api/schema";

type User = components["schemas"]["User"];

type AuthContextValue = {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const SIGNED_IN_MARKER = "chessmind_was_signed_in";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ user: User }>("/api/v1/auth/me")
      .then((value) => { if (active) setUser(value.user); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const value = await api<{ user: User }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setUser(value.user);
    // Marker is set in api() on successful response
  }, []);

  const register = useCallback(async (email: string, password: string, displayName?: string) => {
    const value = await api<{ user: User }>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, ...(displayName ? { display_name: displayName } : {}) }),
    });
    setUser(value.user);
    // Marker is set in api() on successful response
  }, []);

  const logout = useCallback(async () => {
    try {
      await api<void>("/api/v1/auth/logout", { method: "POST" });
    } catch (cause: unknown) {
      const apiError = cause instanceof ApiError ? cause : null;
      if (apiError && apiError.status === 401) {
        // Server says we're already logged out, just clear local state
      } else {
        // For other errors, still clear local state but don't throw
      }
    } finally {
      setUser(null);
      // Marker is cleared in api() on successful logout response
    }
  }, []);

  const value = useMemo(() => ({ user, ready, login, register, logout }), [user, ready, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
