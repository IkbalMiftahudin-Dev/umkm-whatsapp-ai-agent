import { describe, expect, it } from 'vitest';
import { normalizeWhatsAppPhone } from './phone.js';
import { formatRupiah } from './currency.js';

describe('normalizeWhatsAppPhone', () => {
  it('normalizes Indonesian local format starting with 08 to 628...', () => {
    expect(normalizeWhatsAppPhone('081234567890')).toBe('6281234567890');
  });

  it('normalizes international format with leading +', () => {
    expect(normalizeWhatsAppPhone('+6281234567890')).toBe('6281234567890');
  });

  it('strips spaces, dashes, and parentheses', () => {
    expect(normalizeWhatsAppPhone('62 812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsAppPhone('+62 (812) 3456 7890')).toBe('6281234567890');
  });

  it('strips WAHA / WhatsApp JID suffix', () => {
    expect(normalizeWhatsAppPhone('6281234567890@c.us')).toBe('6281234567890');
    expect(normalizeWhatsAppPhone('6281234567890@s.whatsapp.net')).toBe('6281234567890');
  });

  it('throws on empty or invalid phone numbers', () => {
    expect(() => normalizeWhatsAppPhone('')).toThrow();
    expect(() => normalizeWhatsAppPhone('123')).toThrow();
    expect(() => normalizeWhatsAppPhone('abc')).toThrow();
  });
});

describe('formatRupiah', () => {
  it('formats bigint and integer values without decimals', () => {
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(18000)).toBe('Rp 18.000');
    expect(formatRupiah(1250000n)).toBe('Rp 1.250.000');
    expect(formatRupiah(-25000n)).toBe('-Rp 25.000');
  });

  it('rejects non-integer floating-point values', () => {
    expect(() => formatRupiah(18000.5)).toThrow();
  });
});
