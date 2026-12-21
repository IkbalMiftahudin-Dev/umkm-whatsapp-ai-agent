import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyMetaSignature } from './hmac.js';

describe('verifyMetaSignature', () => {
  const secret = 'test-meta-app-secret';
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const validSig = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

  it('returns true for a valid sha256 signature', () => {
    expect(verifyMetaSignature(body, validSig, secret)).toBe(true);
  });

  it('returns false when payload is tampered with', () => {
    expect(verifyMetaSignature(`${body} `, validSig, secret)).toBe(false);
  });

  it('returns false when signature header is missing or malformed', () => {
    expect(verifyMetaSignature(body, undefined, secret)).toBe(false);
    expect(verifyMetaSignature(body, 'md5=1234', secret)).toBe(false);
    expect(verifyMetaSignature(body, 'sha256=not-hex', secret)).toBe(false);
  });

  it('returns false when app secret does not match', () => {
    expect(verifyMetaSignature(body, validSig, 'wrong-secret')).toBe(false);
  });
});
