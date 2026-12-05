'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeIndianPhone, type Me } from '@qless/shared';
import { api } from './api';
import { isDemo } from './env';
import { supabase } from './supabase';

type AuthContextValue = {
  user: Me | null;
  loading: boolean;
  demo: boolean;
  sendOtp: (phone10: string) => Promise<void>;
  verifyOtp: (phone10: string, token: string) => Promise<{ needsName: boolean }>;
  saveName: (name: string) => Promise<void>;
  demoSignIn: (phone?: string, name?: string) => Promise<Me>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const DEMO_KEY = 'qless.demoUser';

function makeDemoUser(phone = '+919000000010', name = 'Ravi Kumar'): Me {
  return {
    id: '00000000-0000-4000-8000-000000000010',
    phone,
    name,
    staffMemberships: [{ branchId: '00000000-0000-4000-8000-000000000001', branchName: 'Citizen Service Centre — Demo', role: 'admin' }],
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (isDemo) {
        try {
          const raw = localStorage.getItem(DEMO_KEY);
          if (raw && alive) setUser(JSON.parse(raw) as Me);
        } catch {
          /* ignore */
        }
        if (alive) setLoading(false);
        return;
      }
      if (!supabase) {
        if (alive) setLoading(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        try {
          const me = await api.getMe();
          if (alive) setUser(me);
        } catch {
          /* token may be stale */
        }
      }
      if (alive) setLoading(false);
      const { data: sub } = supabase.auth.onAuthStateChange(async (event) => {
        if (event === 'SIGNED_OUT') {
          setUser(null);
          queryClient.clear();
        }
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          await refreshMe();
        }
      });
      return () => sub.subscription.unsubscribe();
    })();
    return () => {
      alive = false;
    };
  }, [queryClient, refreshMe]);

  const demoSignIn = useCallback(async (phone = '+919000000010', name = 'Ravi Kumar') => {
    const me = makeDemoUser(phone, name);
    localStorage.setItem(DEMO_KEY, JSON.stringify(me));
    setUser(me);
    return me;
  }, []);

  const sendOtp = useCallback(async (phone10: string) => {
    const phone = normalizeIndianPhone(phone10);
    if (!phone) throw new Error('Enter a valid 10-digit Indian mobile number.');
    if (isDemo || !supabase) throw new Error('OTP needs Supabase configured. Use the demo sign-in below.');
    const { error } = await supabase.auth.signInWithOtp({ phone });
    if (error) throw new Error(error.message);
  }, []);

  const verifyOtp = useCallback(
    async (phone10: string, token: string) => {
      const phone = normalizeIndianPhone(phone10);
      if (!phone) throw new Error('Enter a valid 10-digit Indian mobile number.');
      if (isDemo || !supabase) {
        const me = await demoSignIn(phone);
        return { needsName: !me.name };
      }
      const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' });
      if (error) throw new Error(error.message);
      const me = await api.getMe();
      setUser(me);
      return { needsName: !me.name };
    },
    [demoSignIn],
  );

  const saveName = useCallback(async (name: string) => {
    const me = await api.updateMe({ body: { name } });
    setUser(me);
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(DEMO_KEY);
    if (supabase) await supabase.auth.signOut();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, loading, demo: isDemo, sendOtp, verifyOtp, saveName, demoSignIn, signOut, refreshMe }),
    [user, loading, sendOtp, verifyOtp, saveName, demoSignIn, signOut, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
