import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

describe('GET /health', () => {
  it('returns 200 when Redis ping succeeds', async () => {
    const app = createApp({
      checkRedis: async () => ({ ok: true, latencyMs: 2 }),
    });

    const res = await app.request('/health');
    const body = (await res.json()) as { status: string; checks: { redis: { ok: boolean } } };

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.checks.redis.ok).toBe(true);
  });

  it('returns 503 degraded when Redis ping fails', async () => {
    const app = createApp({
      checkRedis: async () => ({ ok: false, error: 'Connection refused' }),
    });

    const res = await app.request('/health');
    const body = (await res.json()) as { status: string; checks: { redis: { ok: boolean } } };

    expect(res.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.checks.redis.ok).toBe(false);
  });
});
