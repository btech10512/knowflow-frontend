import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, SESSION_EXPIRED_EVENT } from "@/lib/api";
import { tokenStore } from "@/lib/tokens";

interface Profile {
  email: string;
  full_name?: string;
}

interface AuthState {
  isAuthenticated: boolean;
  profile: Profile | null;
  login: (email: string, password: string) => Promise<void>;
  register: (full_name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  sessionExpired: boolean;
}

const PROFILE_KEY = "kf.profile";
const Ctx = createContext<AuthState | null>(null);

function loadProfile(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [authed, setAuthed] = useState(() => !!tokenStore.getAccess());
  const [profile, setProfile] = useState<Profile | null>(loadProfile);
  const [sessionExpired, setSessionExpired] = useState(false);

  const logout = useCallback(() => {
    tokenStore.clear();
    localStorage.removeItem(PROFILE_KEY);
    setAuthed(false);
    setProfile(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    const onExpired = () => {
      setSessionExpired(true);
      logout();
    };
    // Keep multiple tabs in sync.
    const onStorage = (e: StorageEvent) => {
      if (e.key === "kf.access_token") setAuthed(!!e.newValue);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener("storage", onStorage);
    };
  }, [logout]);

  const saveProfile = (p: Profile) => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    setProfile(p);
  };

  const login = useCallback(async (email: string, password: string) => {
    const t = await api.login({ email, password });
    tokenStore.set(t.access_token, t.refresh_token);
    const prev = loadProfile();
    saveProfile({ email, full_name: prev?.email === email ? prev.full_name : undefined });
    setSessionExpired(false);
    setAuthed(true);
  }, []);

  const register = useCallback(
    async (full_name: string, email: string, password: string) => {
      await api.register({ full_name, email, password });
      saveProfile({ email, full_name });
      const t = await api.login({ email, password });
      tokenStore.set(t.access_token, t.refresh_token);
      setSessionExpired(false);
      setAuthed(true);
    },
    [],
  );

  const value = useMemo(
    () => ({ isAuthenticated: authed, profile, login, register, logout, sessionExpired }),
    [authed, profile, login, register, logout, sessionExpired],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}
