import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type {
  DebouncedMessageBatch,
  InboundMediaDescriptor,
  NormalizedInboundMessage,
} from '@umkm/shared';

export interface DebounceStore {
  appendAndSetToken(
    bufferKey: string,
    tokenKey: string,
    serializedMessage: string,
    token: string,
    ttlMs: number,
  ): Promise<void>;
  drainIfTokenMatches(
    bufferKey: string,
    tokenKey: string,
    expectedToken: string,
  ): Promise<string[] | null>;
}

const ATOMIC_DRAIN_LUA = `
local current = redis.call('GET', KEYS[2])
if current ~= ARGV[1] then
  return nil
end
local items = redis.call('LRANGE', KEYS[1], 0, -1)
redis.call('DEL', KEYS[1], KEYS[2])
return items
`;

export class RedisDebounceStore implements DebounceStore {
  constructor(private readonly client: Redis) {}

  private async ensureConnected(): Promise<void> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
  }

  public async appendAndSetToken(
    bufferKey: string,
    tokenKey: string,
    serializedMessage: string,
    token: string,
    ttlMs: number,
  ): Promise<void> {
    await this.ensureConnected();
    const pipeline = this.client.multi();
    pipeline.rpush(bufferKey, serializedMessage);
    pipeline.pexpire(bufferKey, ttlMs);
    pipeline.set(tokenKey, token, 'PX', ttlMs);
    await pipeline.exec();
  }

  public async drainIfTokenMatches(
    bufferKey: string,
    tokenKey: string,
    expectedToken: string,
  ): Promise<string[] | null> {
    await this.ensureConnected();
    const result = await this.client.eval(ATOMIC_DRAIN_LUA, 2, bufferKey, tokenKey, expectedToken);
    if (!Array.isArray(result)) {
      return null;
    }
    return result.map((item) => String(item));
  }
}

export interface MessageDebouncerOptions {
  store: DebounceStore;
  /** Debounce window in milliseconds (recommended 3000–5000ms) */
  windowMs?: number;
  onBatchReady: (batch: DebouncedMessageBatch) => Promise<void> | void;
  onError?: (err: unknown) => void;
}

export class MessageDebouncer {
  private readonly store: DebounceStore;
  private readonly windowMs: number;
  private readonly onBatchReady: (batch: DebouncedMessageBatch) => Promise<void> | void;
  private readonly onError: (err: unknown) => void;
  private readonly pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: MessageDebouncerOptions) {
    this.store = options.store;
    this.windowMs = options.windowMs ?? 3500;
    this.onBatchReady = options.onBatchReady;
    this.onError =
      options.onError ??
      ((err) => {
        console.error('[MessageDebouncer] Error processing debounced batch:', err);
      });
  }

  public async enqueue(tenantId: string, message: NormalizedInboundMessage): Promise<void> {
    const sessionKey = `${tenantId}:${message.senderPhone}`;
    const bufferKey = `wa:debounce:buf:${sessionKey}`;
    const tokenKey = `wa:debounce:token:${sessionKey}`;
    const token = randomUUID();

    // Keep Redis TTL safely longer than the debounce window
    const redisTtlMs = Math.max(this.windowMs * 4, 15_000);
    await this.store.appendAndSetToken(
      bufferKey,
      tokenKey,
      JSON.stringify(message),
      token,
      redisTtlMs,
    );

    const existingTimer = this.pendingTimers.get(sessionKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.pendingTimers.delete(sessionKey);
      void this.flushIfLatest(tenantId, bufferKey, tokenKey, token);
    }, this.windowMs);

    this.pendingTimers.set(sessionKey, timer);
  }

  private async flushIfLatest(
    tenantId: string,
    bufferKey: string,
    tokenKey: string,
    token: string,
  ): Promise<void> {
    try {
      const rawItems = await this.store.drainIfTokenMatches(bufferKey, tokenKey, token);
      if (!rawItems || rawItems.length === 0) {
        return;
      }

      const messages: NormalizedInboundMessage[] = rawItems.map(
        (raw) => JSON.parse(raw) as NormalizedInboundMessage,
      );
      const first = messages[0];
      if (!first) {
        return;
      }

      const combinedText = messages
        .map((m) => m.text?.trim())
        .filter((t): t is string => Boolean(t && t.length > 0))
        .join('\n');

      const mediaItems: InboundMediaDescriptor[] = messages
        .map((m) => m.media)
        .filter((m): m is InboundMediaDescriptor => Boolean(m));

      const senderName = [...messages].reverse().find((m) => m.senderName)?.senderName;

      const batch: DebouncedMessageBatch = {
        tenantId,
        provider: first.provider,
        senderPhone: first.senderPhone,
        senderName,
        combinedText,
        messages,
        mediaItems,
      };

      await this.onBatchReady(batch);
    } catch (err) {
      this.onError(err);
    }
  }

  public clearAllTimers(): void {
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
  }
}
