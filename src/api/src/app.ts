import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './config/env.js';
import { pingRedis } from './lib/redis.js';
import { createAdminRoutes, type AdminRouterDependencies } from './routes/admin.js';
import { createWebhookRoutes, type WebhookRouterDependencies } from './routes/webhook.js';

export interface AppDependencies {
  checkRedis?: typeof pingRedis;
  webhook?: WebhookRouterDependencies;
  admin?: AdminRouterDependencies;
}

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono();
  const checkRedis = deps.checkRedis ?? pingRedis;

  app.use(
    '*',
    cors({
      origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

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
