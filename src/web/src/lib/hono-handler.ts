import { createApp } from '@umkm/api';
import { handle } from 'hono/vercel';

let cachedApp: ReturnType<typeof createApp> | null = null;

export function getHonoApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export function getVercelHandler() {
  return handle(getHonoApp());
}
