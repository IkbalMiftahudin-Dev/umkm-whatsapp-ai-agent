import type { MiddlewareHandler } from 'hono';
import type { Redis } from 'ioredis';

export interface RateLimitStore {
  increment(key: string, windowSeconds: number): Promise<number>;
}

export class RedisRateLimitStore implements RateLimitStore {
  constructor(private readonly client: Redis) {}

  public async increment(key: string, windowSeconds: number): Promise<number> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, windowSeconds);
    }
    return count;
  }
}

export interface RateLimitOptions {
  store: RateLimitStore;
  prefix: string;
  maxRequests: number;
  windowSeconds: number;
}

/**
 * Redis-backed fixed-window rate limiter middleware.
 * Fails open if Redis is temporarily unavailable so legitimate traffic is not blocked.
 */
export function createRateLimitMiddleware(options: RateLimitOptions): MiddlewareHandler {
  return async (c, next) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip') ||
      'local';
    const key = `rl:${options.prefix}:${ip}`;

    try {
      const current = await options.store.increment(key, options.windowSeconds);
      c.header('X-RateLimit-Limit', String(options.maxRequests));
      c.header('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - current)));

      if (current > options.maxRequests) {
        return c.json(
          { error: 'Too Many Requests: batas permintaan terlampaui, coba beberapa saat lagi.' },
          429,
        );
      }
    } catch {
      // Fail open if Redis is unreachable
    }

    await next();
  };
}
