import { createHmac } from 'node:crypto';
import type { DebouncedMessageBatch, Tenant } from '@umkm/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { MessageDebouncer, type DebounceStore } from '../whatsapp/debouncer.js';
import type { IdempotencyStore } from '../whatsapp/idempotency.js';

const MOCK_TENANT: Tenant = {
  id: '11111111-1111-4111-8111-111111111111',
  business_name: 'Warung Kopi Santai',
  wa_phone_number_id: 'waha-default-session',
  wa_display_number: '628111000222',
  qris_image_url: null,
  bot_persona: 'Ramah',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

function createTestStores() {
  const seen = new Set<string>();
  const idempotencyStore: IdempotencyStore = {
    claim: async (key) => {
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    },
  };

  const buffers = new Map<string, string[]>();
  const tokens = new Map<string, string>();
  const debounceStore: DebounceStore = {
    appendAndSetToken: async (bufKey, tokKey, msg, tok) => {
      const list = buffers.get(bufKey) ?? [];
      list.push(msg);
      buffers.set(bufKey, list);
      tokens.set(tokKey, tok);
    },
    drainIfTokenMatches: async (bufKey, tokKey, expected) => {
      if (tokens.get(tokKey) !== expected) return null;
      const items = buffers.get(bufKey) ?? [];
      buffers.delete(bufKey);
      tokens.delete(tokKey);
      return items;
    },
  };

  return { idempotencyStore, debounceStore };
}

describe('Webhook routes', () => {
  it('verifies Meta GET /webhook/whatsapp challenge', async () => {
    const app = createApp({
      webhook: { metaVerifyToken: 'my-verify-token' },
    });

    const okRes = await app.request(
      '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=my-verify-token&hub.challenge=123456',
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toBe('123456');

    const badRes = await app.request(
      '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123456',
    );
    expect(badRes.status).toBe(403);
  });

  it('rejects Meta POST /webhook/whatsapp with invalid HMAC signature', async () => {
    const app = createApp({
      webhook: { metaAppSecret: 'super-secret' },
    });

    const res = await app.request('/webhook/whatsapp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': 'sha256=deadbeef',
      },
      body: JSON.stringify({ entry: [] }),
    });

    expect(res.status).toBe(401);
  });

  it('accepts valid Meta POST /webhook/whatsapp and debounces messages', async () => {
    const batches: DebouncedMessageBatch[] = [];
    const { idempotencyStore, debounceStore } = createTestStores();
    const secret = 'meta-secret-123';

    const app = createApp({
      webhook: {
        metaAppSecret: secret,
        resolveTenant: async () => MOCK_TENANT,
        idempotencyStore,
        debouncer: new MessageDebouncer({
          store: debounceStore,
          windowMs: 30,
          onBatchReady: (batch) => {
            batches.push(batch);
          },
        }),
      },
    });

    const payload = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '100200300', display_phone_number: '628111000222' },
                messages: [
                  {
                    id: 'wamid.unique-1',
                    from: '6281234567890',
                    timestamp: '1734740000',
                    type: 'text',
                    text: { body: 'Cek stok kopi' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const sig = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;

    const res = await app.request('/webhook/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: payload,
    });

    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 80));
    expect(batches).toHaveLength(1);
    expect(batches[0]?.combinedText).toBe('Cek stok kopi');
  });

  it('validates WAHA API key and ingests WAHA messages', async () => {
    const batches: DebouncedMessageBatch[] = [];
    const { idempotencyStore, debounceStore } = createTestStores();

    const app = createApp({
      webhook: {
        wahaApiKey: 'waha-secret',
        resolveTenant: async () => MOCK_TENANT,
        idempotencyStore,
        debouncer: new MessageDebouncer({
          store: debounceStore,
          windowMs: 30,
          onBatchReady: (batch) => {
            batches.push(batch);
          },
        }),
      },
    });

    const unauth = await app.request('/webhook/waha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'message' }),
    });
    expect(unauth.status).toBe(401);

    const ok = await app.request('/webhook/waha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': 'waha-secret' },
      body: JSON.stringify({
        event: 'message',
        session: 'default',
        payload: {
          id: 'waha-1',
          from: '6281234567890@c.us',
          fromMe: false,
          body: 'Halo dari WAHA',
        },
      }),
    });

    expect(ok.status).toBe(200);
    await new Promise((r) => setTimeout(r, 80));
    expect(batches).toHaveLength(1);
    expect(batches[0]?.combinedText).toBe('Halo dari WAHA');
  });
});
