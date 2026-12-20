import { serve } from '@/server/next';

/**
 * Server-side read of a public API endpoint, straight from the database (no network hop). The pages that use it are cached
 * for five minutes. Returns null when it fails, so a public page still renders its text.
 */
export async function publicGet<T>(path: string): Promise<T | null> {
  try {
    const res = await serve(new Request(`http://internal/api/v1${path}`));
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
