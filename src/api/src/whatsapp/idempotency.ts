import type { Redis } from 'ioredis';

const DEFAULT_IDEMPOTENCY_TTL_SECONDS = 86_400; // 24 hours

export interface IdempotencyStore {
  claim(key: string, ttlSeconds: number): Promise<boolean>;
}

export class RedisIdempotencyStore implements IdempotencyStore {
  constructor(private readonly client: Redis) {}

  public async claim(key: string, ttlSeconds: number): Promise<boolean> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
    const result = await this.client.set(key, '1', 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }
}

export function buildIdempotencyKey(tenantId: string, messageId: string): string {
  return `wa:idemp:${tenantId}:${messageId}`;
}

/**
 * Claims an idempotency lock for a WhatsApp message_id.
 * Returns `true` if this is the first time seeing the message, `false` if it is a duplicate retry.
 */
export async function claimMessageIdempotency(
  store: IdempotencyStore,
  tenantId: string,
  messageId: string,
  ttlSeconds = DEFAULT_IDEMPOTENCY_TTL_SECONDS,
): Promise<boolean> {
  const key = buildIdempotencyKey(tenantId, messageId);
  return store.claim(key, ttlSeconds);
}
