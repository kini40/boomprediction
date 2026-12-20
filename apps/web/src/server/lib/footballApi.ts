import { config } from '../env';

export class FootballApiError extends Error {}
/** The provider turned the request away for coming too fast: worth asking again shortly. */
class RateLimitError extends FootballApiError {}

let dailyRemaining: number | null = null;
/** Requests left today according to the provider's last response (null until the first call). */
export const requestsRemaining = () => dailyRemaining;
export const footballApiEnabled = () => !!config.API_FOOTBALL_KEY;

// Waits before asking again. The provider limits each IP address as well as each key, and Workers share addresses with
// other customers, so a request can be turned away while our own quota is barely used.
const RETRY_AFTER_MS = [500, 1_500, 4_000];

// The provider enforces a per-minute cap, so every request waits for its slot (~4 per second at most).
/** Milliseconds between requests; a test that fakes the provider sets it to 0. */
export const pacing = { gapMs: 260 };
let nextSlot = 0;
async function slot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + pacing.gapMs;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/** GET against API-Football; returns the `response` array. The key travels only in a header. */
export async function fb<T = any>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T[]> {
  return (await fbPaged<T>(path, params)).items;
}

/** Like `fb`, but also reports how many pages the provider has for this query (`page` selects one). */
export async function fbPaged<T = any>(
  path: string, params: Record<string, string | number | undefined> = {},
): Promise<{ items: T[]; pages: number }> {
  if (!config.API_FOOTBALL_KEY) throw new FootballApiError('API_FOOTBALL_KEY is not configured');
  for (let attempt = 0; ; attempt++) {
    await slot();
    try {
      return await request<T>(path, params);
    } catch (e) {
      if (!(e instanceof RateLimitError) || attempt >= RETRY_AFTER_MS.length) throw e;
      await new Promise((r) => setTimeout(r, RETRY_AFTER_MS[attempt]));
    }
  }
}

async function request<T>(
  path: string, params: Record<string, string | number | undefined>,
): Promise<{ items: T[]; pages: number }> {
  if (!config.API_FOOTBALL_KEY) throw new FootballApiError('API_FOOTBALL_KEY is not configured');
  const url = new URL(config.API_FOOTBALL_BASE_URL.replace(/\/$/, '') + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { 'x-apisports-key': config.API_FOOTBALL_KEY },
    signal: AbortSignal.timeout(20_000),
  });
  const rem = res.headers.get('x-ratelimit-requests-remaining');
  if (rem !== null && rem !== '') dailyRemaining = Number(rem);
  if (!res.ok) {
    throw new (res.status === 429 ? RateLimitError : FootballApiError)(`API-Football ${path} returned HTTP ${res.status}`);
  }
  const body: any = await res.json();
  const errs = body?.errors;
  if (Array.isArray(errs) ? errs.length : errs && Object.keys(errs).length) {
    // The per-minute limit arrives as HTTP 200 with a `rateLimit` error in the body.
    throw new (errs.rateLimit ? RateLimitError : FootballApiError)(`API-Football ${path}: ${JSON.stringify(errs)}`);
  }
  return { items: (body?.response ?? []) as T[], pages: Number(body?.paging?.total) || 1 };
}
