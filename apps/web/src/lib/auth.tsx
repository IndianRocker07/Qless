"use client";

import * as React from "react";

const SESSION_KEY = "qless.session.v1";
const PROFILES_KEY = "qless.profiles.v1";

export const DEMO_MINION_PHONE = "9876543210";
export const DEMO_MINION_NAME = "Suresh Babu";
export const DEMO_USER_PHONE = "9000000001";
export const DEMO_USER_NAME = "Ravi Kumar";

const SEEDED_PROFILES: Record<string, string> = {
  [DEMO_MINION_PHONE]: DEMO_MINION_NAME,
  [DEMO_USER_PHONE]: DEMO_USER_NAME,
};

export interface Session {
  phone: string;
  name: string;
}

function readProfiles(): Record<string, string> {
  if (typeof window === "undefined") return { ...SEEDED_PROFILES };
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    return { ...SEEDED_PROFILES, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...SEEDED_PROFILES };
  }
}

export function getProfileName(phone: string): string | null {
  return readProfiles()[phone] ?? null;
}

export function saveProfile(phone: string, name: string) {
  if (typeof window === "undefined") return;
  const profiles = readProfiles();
  profiles[phone] = name;
  window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
}

interface AuthContextValue {
  session: Session | null;
  ready: boolean;
  isMinion: boolean;
  login: (phone: string, name: string) => void;
  logout: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    try {
      // Session is per tab so one browser can run the visitor and the minion
      // side by side. The mock database itself is shared via localStorage.
      const raw = window.sessionStorage.getItem(SESSION_KEY);
      if (raw) setSession(JSON.parse(raw) as Session);
    } catch {
      // ignore malformed session
    }
    setReady(true);
  }, []);

  const login = React.useCallback((phone: string, name: string) => {
    saveProfile(phone, name);
    const next = { phone, name };
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
  }, []);

  const logout = React.useCallback(() => {
    window.sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      session,
      ready,
      isMinion: session?.phone === DEMO_MINION_PHONE,
      login,
      logout,
    }),
    [session, ready, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
