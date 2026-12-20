'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getRefreshToken, hasSession, saveSession, setSessionLostHandler } from '@/lib/api';
import { trackPixel } from '@/lib/pixel';
import type { AuthResponse, User } from '@/lib/types';

interface AuthCtx {
  user: User | null;
  /** false until the stored session has been checked once */
  ready: boolean;
  login(email: string, password: string): Promise<User>;
  register(name: string, email: string, password: string): Promise<User>;
  verifyOtp(email: string, code: string): Promise<User>;
  logout(): Promise<void>;
  refreshUser(): Promise<User | null>;
  setUser(u: User | null): void;
}
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refreshUser = useCallback(async () => {
    if (!hasSession()) { setUser(null); return null; }
    try {
      const { user: u } = await api<{ user: User }>('/me');
      setUser(u);
      return u;
    } catch (e: any) {
      if (e?.status === 401) { saveSession(null); setUser(null); }
      return null;
    }
  }, []);

  useEffect(() => {
    setSessionLostHandler(() => setUser(null));
    refreshUser().finally(() => setReady(true));
    return () => setSessionLostHandler(null);
  }, [refreshUser]);

  const accept = useCallback((r: AuthResponse) => {
    saveSession({ accessToken: r.accessToken, refreshToken: r.refreshToken });
    setUser(r.user);
    return r.user;
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    user, ready, setUser, refreshUser,
    login: async (email, password) => accept(await api<AuthResponse>('/auth/login', { body: { email, password }, auth: false })),
    register: async (name, email, password) => {
      const created = accept(await api<AuthResponse>('/auth/register', { body: { name, email, password }, auth: false }));
      trackPixel('CompleteRegistration'); // only here: signing in to an existing account does not count
      return created;
    },
    verifyOtp: async (email, code) => accept(await api<AuthResponse>('/auth/otp/verify', { body: { email, code }, auth: false })),
    logout: async () => {
      const rt = getRefreshToken();
      saveSession(null);
      setUser(null);
      if (rt) await api('/auth/logout', { body: { refreshToken: rt }, auth: false }).catch(() => {});
    },
  }), [user, ready, accept, refreshUser]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
