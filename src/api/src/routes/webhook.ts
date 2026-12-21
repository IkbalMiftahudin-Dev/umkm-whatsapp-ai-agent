import type { DebouncedMessageBatch, NormalizedInboundMessage } from '@umkm/shared';
import { Hono } from 'hono';
import { AgentOrchestrator } from '../agent/orchestrator.js';
import { env } from '../config/env.js';
import { redis } from '../lib/redis.js';
import { resolveTenantByReceiver, type TenantResolver } from '../services/tenant-resolver.js';
import { MessageDebouncer, RedisDebounceStore } from '../whatsapp/debouncer.js';
import { verifyMetaSignature } from '../whatsapp/hmac.js';
import {
  claimMessageIdempotency,
  RedisIdempotencyStore,
  type IdempotencyStore,
} from '../whatsapp/idempotency.js';
import { MetaWhatsAppAdapter } from '../whatsapp/meta-adapter.js';
import { WahaWhatsAppAdapter } from '../whatsapp/waha-adapter.js';

export interface WebhookRouterDependencies {
  metaVerifyToken?: string;
  metaAppSecret?: string;
  wahaApiKey?: string;
  metaAdapter?: MetaWhatsAppAdapter;
  wahaAdapter?: WahaWhatsAppAdapter;
  resolveTenant?: TenantResolver;
  idempotencyStore?: IdempotencyStore;
  debouncer?: MessageDebouncer;
  orchestrator?: AgentOrchestrator;
  onBatchReady?: (batch: DebouncedMessageBatch) => Promise<void> | void;
}

export function createWebhookRoutes(deps: WebhookRouterDependencies = {}) {
  const router = new Hono();

  const metaVerifyToken = deps.metaVerifyToken ?? env.META_WA_VERIFY_TOKEN ?? '';
  const metaAppSecret = deps.metaAppSecret ?? env.META_WA_APP_SECRET ?? '';
  const wahaApiKey = deps.wahaApiKey ?? env.WAHA_API_KEY ?? '';

  const metaAdapter =
    deps.metaAdapter ??
    new MetaWhatsAppAdapter({
      accessToken: env.META_WA_TOKEN ?? '',
    });

  const wahaAdapter =
    deps.wahaAdapter ??
    new WahaWhatsAppAdapter({
      baseUrl: env.WAHA_BASE_URL ?? 'http://localhost:3001',
      apiKey: wahaApiKey,
      defaultSession: env.WAHA_SESSION,
    });

  const resolveTenant = deps.resolveTenant ?? resolveTenantByReceiver;
  const idempotencyStore = deps.idempotencyStore ?? new RedisIdempotencyStore(redis);
  const orchestrator =
    deps.orchestrator ??
    new AgentOrchestrator({
      getAdapter: (provider) => (provider === 'meta_cloud' ? metaAdapter : wahaAdapter),
    });

  const onBatchReady =
    deps.onBatchReady ??
    (async (batch) => {
      await orchestrator.handleDebouncedBatch(batch);
    });

  const debouncer =
    deps.debouncer ??
    new MessageDebouncer({
      store: new RedisDebounceStore(redis),
      windowMs: 3500,
      onBatchReady,
    });

  async function ingestMessages(messages: NormalizedInboundMessage[]): Promise<void> {
    for (const msg of messages) {
      const tenant = await resolveTenant({
        receiverPhoneId: msg.receiverPhoneId,
        receiverPhone: msg.receiverPhone,
      });

      if (!tenant) {
        console.warn(
          `[Webhook] Tenant tidak ditemukan untuk receiverPhoneId="${msg.receiverPhoneId}"`,
        );
        continue;
      }

      const isFirstSeen = await claimMessageIdempotency(
        idempotencyStore,
        tenant.id,
        msg.messageId,
      );

      if (!isFirstSeen) {
        console.log(
          `[Webhook] Duplicate message ignored (tenant=${tenant.id}, messageId=${msg.messageId})`,
        );
        continue;
      }

      await debouncer.enqueue(tenant.id, msg);
    }
  }

  // 1. Meta WhatsApp Cloud API — Webhook Verification Challenge
  router.get('/whatsapp', (c) => {
    const mode = c.req.query('hub.mode');
    const token = c.req.query('hub.verify_token');
    const challenge = c.req.query('hub.challenge');

    if (mode === 'subscribe' && metaVerifyToken && token === metaVerifyToken && challenge) {
      return c.text(challenge, 200);
    }

    return c.json({ error: 'Forbidden: invalid verify token' }, 403);
  });

  // 2. Meta WhatsApp Cloud API — Inbound Events (HMAC-SHA256 Verified)
  router.post('/whatsapp', async (c) => {
    const rawBody = await c.req.text();
    const signature = c.req.header('x-hub-signature-256');

    if (!verifyMetaSignature(rawBody, signature, metaAppSecret)) {
      return c.json({ error: 'Unauthorized: invalid webhook signature' }, 401);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return c.json({ error: 'Bad Request: invalid JSON payload' }, 400);
    }

    const messages = metaAdapter.parseWebhook(payload);
    if (messages.length > 0) {
      // Respond 200 OK immediately; process ingestion asynchronously
      void ingestMessages(messages).catch((err) => {
        console.error('[Webhook:Meta] Async ingestion error:', err);
      });
    }

    return c.json({ received: true, count: messages.length }, 200);
  });

  // 3. WAHA (Local Prototyping) — Inbound Events
  router.post('/waha', async (c) => {
    if (wahaApiKey) {
      const providedKey = c.req.header('x-api-key');
      if (providedKey !== wahaApiKey) {
        return c.json({ error: 'Unauthorized: invalid WAHA API key' }, 401);
      }
    }

    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json({ error: 'Bad Request: invalid JSON payload' }, 400);
    }

    const messages = wahaAdapter.parseWebhook(payload);
    if (messages.length > 0) {
      void ingestMessages(messages).catch((err) => {
        console.error('[Webhook:WAHA] Async ingestion error:', err);
      });
    }

    return c.json({ received: true, count: messages.length }, 200);
  });

  return router;
}
