import type { Tenant } from '@umkm/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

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

describe('Admin API input validation', () => {
  const app = createApp({
    admin: {
      resolveActiveTenant: async () => MOCK_TENANT,
    },
  });

  it('rejects product with decimal or negative price_idr', async () => {
    const resDecimal = await app.request('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Kopi', price_idr: 15000.5, stock: 10 }),
    });
    expect(resDecimal.status).toBe(400);

    const resNegative = await app.request('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Kopi', price_idr: -100, stock: 10 }),
    });
    expect(resNegative.status).toBe(400);
  });

  it('rejects transaction with non-positive amount_idr', async () => {
    const res = await app.request('/api/admin/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'IN',
        category: 'Penjualan',
        amount_idr: 0,
        description: 'Invalid zero amount',
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects invalid WhatsApp phone number on whitelist creation', async () => {
    const res = await app.request('/api/admin/settings/whitelist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone_number: '123',
        full_name: 'Invalid Phone',
        role: 'owner',
      }),
    });
    expect(res.status).toBe(400);
  });
});
