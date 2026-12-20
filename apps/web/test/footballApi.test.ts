import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { env, setEnv } from '../src/server/env';
import { fb } from '../src/server/lib/footballApi';

const TOO_FAST = { response: [], errors: { rateLimit: 'Too many requests. You have exceeded the limit of requests per minute.' } };
const replies = (...bodies: unknown[]) => {
  const fetch = vi.fn(async () => Response.json(bodies.length > 1 ? bodies.shift() : bodies[0]));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

describe('football provider requests', () => {
  beforeAll(() => setEnv({ ...env(), API_FOOTBALL_KEY: 'test-key' }));
  afterEach(() => { vi.unstubAllGlobals(); });

  it('asks again when turned away for coming too fast (sent as HTTP 200)', async () => {
    const fetch = replies(TOO_FAST, { response: [1], errors: [] });
    expect(await fb('/standings')).toEqual([1]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up after a few tries', async () => {
    const fetch = replies(TOO_FAST);
    await expect(fb('/standings')).rejects.toThrow('rateLimit');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('does not repeat other refusals, such as a spent daily quota', async () => {
    const fetch = replies({ response: [], errors: { requests: 'You have reached the request limit for the day' } });
    await expect(fb('/standings')).rejects.toThrow('limit for the day');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
