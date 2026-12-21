import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createRateLimitMiddleware, type RateLimitStore } from './rate-limit.js';

describe('createRateLimitMiddleware', () => {
  it('allows requests within limit and returns 429 once exceeded', async () => {
    const counts = new Map<string, number>();
    const store: RateLimitStore = {
      increment: async (key) => {
        const next = (counts.get(key) ?? 0) + 1;
        counts.set(key, next);
        return next;
      },
    };

    const app = new Hono();
    app.use(
      '*',
      createRateLimitMiddleware({
        store,
        prefix: 'test',
        maxRequests: 2,
        windowSeconds: 60,
      }),
    );
    app.get('/ping', (c) => c.json({ ok: true }));

    const r1 = await app.request('/ping', { headers: { 'x-forwarded-for': '1.2.3.4' } });
    const r2 = await app.request('/ping', { headers: { 'x-forwarded-for': '1.2.3.4' } });
    const r3 = await app.request('/ping', { headers: { 'x-forwarded-for': '1.2.3.4' } });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });
});
