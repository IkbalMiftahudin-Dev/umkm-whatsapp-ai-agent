import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './config/env.js';
import { pingRedis, redis } from './lib/redis.js';
import {
  createRateLimitMiddleware,
  RedisRateLimitStore,
  type RateLimitStore,
} from './middleware/rate-limit.js';
import { createAdminRoutes, type AdminRouterDependencies } from './routes/admin.js';
import { createWebhookRoutes, type WebhookRouterDependencies } from './routes/webhook.js';

export interface AppDependencies {
  checkRedis?: typeof pingRedis;
  webhook?: WebhookRouterDependencies;
  admin?: AdminRouterDependencies;
  rateLimitStore?: RateLimitStore;
  disableRateLimit?: boolean;
}

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono();
  const checkRedis = deps.checkRedis ?? pingRedis;
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    '*',
    cors({
      origin: allowedOrigins,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  if (!deps.disableRateLimit && env.NODE_ENV !== 'test') {
    const store = deps.rateLimitStore ?? new RedisRateLimitStore(redis);
    app.use(
      '/webhook/*',
      createRateLimitMiddleware({ store, prefix: 'webhook', maxRequests: 120, windowSeconds: 60 }),
    );
    app.use(
      '/api/admin/*',
      createRateLimitMiddleware({ store, prefix: 'admin', maxRequests: 180, windowSeconds: 60 }),
    );
  }

  app.get('/health', async (c) => {
    const redisCheck = await checkRedis();
    const overallStatus = redisCheck.ok ? 'ok' : 'degraded';

    return c.json(
      {
        status: overallStatus,
        service: '@umkm/api',
        environment: env.NODE_ENV,
        waProvider: env.WA_PROVIDER,
        timestamp: new Date().toISOString(),
        checks: {
          server: 'ok',
          redis: redisCheck,
        },
      },
      redisCheck.ok ? 200 : 503,
    );
  });

  app.route('/webhook', createWebhookRoutes(deps.webhook));
  app.route('/api/admin', createAdminRoutes(deps.admin));

  return app;
}
