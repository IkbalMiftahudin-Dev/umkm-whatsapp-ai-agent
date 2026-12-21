import type { Tenant } from '@umkm/shared';
import { describe, expect, it } from 'vitest';
import { buildMultimodalUserParts } from './llm-runner.js';
import {
  buildCustomerSystemPrompt,
  buildOwnerSystemPrompt,
  formatCurrentWibContext,
} from './prompts.js';

const MOCK_TENANT: Tenant = {
  id: '11111111-1111-4111-8111-111111111111',
  business_name: 'Warung Kopi Santai',
  wa_phone_number_id: 'waha-default-session',
  wa_display_number: '628111000222',
  qris_image_url: null,
  bot_persona: 'Ramah, singkat, bahasa Indonesia santai tapi sopan.',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

describe('formatCurrentWibContext', () => {
  it('converts UTC timestamp near midnight into next calendar day in WIB (UTC+7)', () => {
    // 2026-12-20 18:30 UTC == 2026-12-21 01:30 WIB
    const utcDate = new Date('2026-12-20T18:30:00.000Z');
    const wib = formatCurrentWibContext(utcDate);

    expect(wib.isoDate).toBe('2026-12-21');
    expect(wib.readableWib).toContain('WIB');
  });
});

describe('Dual-mode system prompts', () => {
  const fixedDate = new Date('2026-12-21T01:00:00.000Z');

  it('builds Customer prompt with anti-hallucination and human handover rules', () => {
    const prompt = buildCustomerSystemPrompt(MOCK_TENANT, fixedDate);
    expect(prompt).toContain('Warung Kopi Santai');
    expect(prompt).toContain('2026-12-21');
    expect(prompt).toContain('DILARANG mengarang harga');
    expect(prompt).toContain('human handover');
  });

  it('builds Owner prompt with draft-to-confirmed bookkeeping rules', () => {
    const prompt = buildOwnerSystemPrompt(MOCK_TENANT, 'Budi Santoso', 'owner', fixedDate);
    expect(prompt).toContain('Budi Santoso');
    expect(prompt).toContain('Pemilik Toko');
    expect(prompt).toContain('status "draft"');
    expect(prompt).toContain('2026-12-21');
  });
});

describe('buildMultimodalUserParts', () => {
  it('builds text, image, and audio file parts for Gemini 2.5 Flash', () => {
    const parts = buildMultimodalUserParts('Ini struk belanja', [
      { buffer: Buffer.from('fake-img'), mimeType: 'image/jpeg', sizeBytes: 8 },
      { buffer: Buffer.from('fake-audio'), mimeType: 'audio/ogg', sizeBytes: 10 },
    ]);

    expect(parts).toHaveLength(3);
    expect(parts[0]).toEqual({ type: 'text', text: 'Ini struk belanja' });
    expect(parts[1]?.type).toBe('image');
    expect(parts[2]?.type).toBe('file');
  });
});
