import type { WhatsAppProvider } from '@umkm/shared';
import { env } from '../config/env.js';
import { MetaWhatsAppAdapter } from './meta-adapter.js';
import type { WhatsAppAdapter } from './types.js';
import { WahaWhatsAppAdapter } from './waha-adapter.js';

export function createWhatsAppAdapter(provider: WhatsAppProvider = env.WA_PROVIDER): WhatsAppAdapter {
  if (provider === 'meta_cloud') {
    return new MetaWhatsAppAdapter({
      accessToken: env.META_WA_TOKEN ?? '',
    });
  }

  return new WahaWhatsAppAdapter({
    baseUrl: env.WAHA_BASE_URL ?? 'http://localhost:3001',
    apiKey: env.WAHA_API_KEY,
    defaultSession: env.WAHA_SESSION,
  });
}
