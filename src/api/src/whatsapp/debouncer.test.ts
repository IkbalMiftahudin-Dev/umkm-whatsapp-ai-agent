import type { DebouncedMessageBatch, NormalizedInboundMessage } from '@umkm/shared';
import { describe, expect, it } from 'vitest';
import { MessageDebouncer, type DebounceStore } from './debouncer.js';
import { claimMessageIdempotency, type IdempotencyStore } from './idempotency.js';

class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly keys = new Set<string>();
  public async claim(key: string): Promise<boolean> {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    return true;
  }
}

class InMemoryDebounceStore implements DebounceStore {
  private readonly buffers = new Map<string, string[]>();
  private readonly tokens = new Map<string, string>();

  public async appendAndSetToken(
    bufferKey: string,
    tokenKey: string,
    serializedMessage: string,
    token: string,
  ): Promise<void> {
    const existing = this.buffers.get(bufferKey) ?? [];
    existing.push(serializedMessage);
    this.buffers.set(bufferKey, existing);
    this.tokens.set(tokenKey, token);
  }

  public async drainIfTokenMatches(
    bufferKey: string,
    tokenKey: string,
    expectedToken: string,
  ): Promise<string[] | null> {
    if (this.tokens.get(tokenKey) !== expectedToken) {
      return null;
    }
    const items = this.buffers.get(bufferKey) ?? [];
    this.buffers.delete(bufferKey);
    this.tokens.delete(tokenKey);
    return items;
  }
}

describe('claimMessageIdempotency', () => {
  it('claims first occurrence and rejects duplicate retries', async () => {
    const store = new InMemoryIdempotencyStore();
    expect(await claimMessageIdempotency(store, 'tenant-1', 'msg-abc')).toBe(true);
    expect(await claimMessageIdempotency(store, 'tenant-1', 'msg-abc')).toBe(false);
    // Different tenant with same messageId is isolated
    expect(await claimMessageIdempotency(store, 'tenant-2', 'msg-abc')).toBe(true);
  });
});

describe('MessageDebouncer', () => {
  it('merges rapid consecutive messages from the same sender into one batch', async () => {
    const batches: DebouncedMessageBatch[] = [];
    const debouncer = new MessageDebouncer({
      store: new InMemoryDebounceStore(),
      windowMs: 60,
      onBatchReady: (batch) => {
        batches.push(batch);
      },
    });

    const makeMsg = (id: string, text: string): NormalizedInboundMessage => ({
      provider: 'waha',
      messageId: id,
      receiverPhoneId: 'waha-default-session',
      senderPhone: '6281234567890',
      senderName: 'Budi',
      timestamp: 1734740000,
      type: 'text',
      text,
    });

    await debouncer.enqueue('tenant-1', makeMsg('m1', 'Halo kak'));
    await new Promise((r) => setTimeout(r, 20));
    await debouncer.enqueue('tenant-1', makeMsg('m2', 'mau pesan'));
    await new Promise((r) => setTimeout(r, 20));
    await debouncer.enqueue('tenant-1', makeMsg('m3', 'kopi susu 2'));

    // Wait for debounce window to flush
    await new Promise((r) => setTimeout(r, 120));

    expect(batches).toHaveLength(1);
    expect(batches[0]?.tenantId).toBe('tenant-1');
    expect(batches[0]?.messages).toHaveLength(3);
    expect(batches[0]?.combinedText).toBe('Halo kak\nmau pesan\nkopi susu 2');
  });
});
