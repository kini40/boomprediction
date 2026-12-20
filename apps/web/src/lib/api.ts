import type { AuthResponse } from './types';

// The API is part of this site, so every address is relative.
const BASE = '/api/v1';
const STORE = 'premierpredictz.session.v1';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

interface Session { accessToken: string; refreshToken: string }
let session: Session | null = null;
let onSessionLost: (() => void) | null = null;

function load(): Session | null {
  if (session) return session;
  if (typeof window === 'undefined') return null;
  try { session = JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { session = null; }
  return session;
}
export function saveSession(s: Session | null) {
  session = s;
  if (typeof window === 'undefined') return;
  if (s) localStorage.setItem(STORE, JSON.stringify(s)); else localStorage.removeItem(STORE);
}
export const hasSession = () => !!load();
export const setSessionLostHandler = (fn: (() => void) | null) => { onSessionLost = fn; };
export const getRefreshToken = () => load()?.refreshToken ?? null;

let refreshing: Promise<boolean> | null = null;
/** Single-flight refresh: concurrent 401s share one rotation (the server revokes reused tokens). */
async function refresh(): Promise<boolean> {
  const cur = load();
  if (!cur) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: cur.refreshToken }),
      });
      if (!res.ok) { saveSession(null); onSessionLost?.(); return false; }
      const data = (await res.json()) as AuthResponse;
      saveSession({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      return true;
    } catch {
      return false; // network blip: keep the session, let the caller surface the error
    } finally {
      setTimeout(() => { refreshing = null; }, 0);
    }
  })();
  return refreshing;
}

export interface RequestOpts { method?: string; body?: unknown; auth?: boolean; form?: FormData; signal?: AbortSignal }

export async function api<T = unknown>(path: string, opts: RequestOpts = {}): Promise<T> {
  const doFetch = () => {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const s = load();
    if (s && opts.auth !== false) headers.authorization = `Bearer ${s.accessToken}`;
    return fetch(`${BASE}${path}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: opts.signal,
    });
  };
  let res: Response;
  try { res = await doFetch(); } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the Premier Predictz server. Check your connection and try again.');
  }
  if (res.status === 401 && opts.auth !== false && load() && (await refresh())) res = await doFetch();
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? 'ERROR', e?.message ?? `Request failed (${res.status})`, e?.details);
  }
  return data as T;
}

export const fetcher = <T,>(path: string) => api<T>(path);
export const assetUrl = (u: string | null | undefined) =>
  !u ? '' : /^https?:/i.test(u) || u.startsWith('/') ? u : `/${u}`;
