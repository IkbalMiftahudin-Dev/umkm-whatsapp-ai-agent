import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  connectTimeout: 2000,
  retryStrategy: () => null,
});

// Prevent unhandled error events when Redis is offline during local startup
redis.on('error', () => {
  // Handled per-command (e.g. healthcheck ping)
});

export async function pingRedis(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const start = Date.now();
  try {
    if (redis.status === 'wait' || redis.status === 'end') {
      await redis.connect();
    }
    const pong = await redis.ping();
    return {
      ok: pong === 'PONG',
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unknown Redis error',
    };
  }
}
