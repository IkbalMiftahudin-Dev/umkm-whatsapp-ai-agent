import type { CoreTool } from 'ai';
import { SupabaseChatMemoryStore, type ChatMemoryStore } from '../../services/chat-memory.js';
import { SupabaseUmkmRepository, type UmkmDomainRepository } from '../../services/umkm-repository.js';
import type { ToolRegistryContext } from '../orchestrator.js';
import { createCustomerTools } from './customer-tools.js';
import { createOwnerTools } from './owner-tools.js';

export interface UmkmToolFactoryDependencies {
  repo?: UmkmDomainRepository;
  memoryStore?: ChatMemoryStore;
  now?: () => Date;
}

/**
 * Returns strictly role-separated tool sets bound to backend-resolved `ctx.tenant.id`:
 * - Owner mode    -> ONLY Owner tools (bookkeeping, stock updates, financial summary)
 * - Customer mode -> ONLY Customer tools (catalog search, order creation, human handover)
 */
export function createUmkmToolsForContext(
  ctx: ToolRegistryContext,
  deps: UmkmToolFactoryDependencies = {},
): Record<string, CoreTool> {
  const repo = deps.repo ?? new SupabaseUmkmRepository();
  const memoryStore = deps.memoryStore ?? new SupabaseChatMemoryStore();

  if (ctx.mode === 'owner') {
    return createOwnerTools(ctx, { repo, now: deps.now });
  }

  return createCustomerTools(ctx, {
    repo,
    memoryStore,
    adapter: ctx.adapter,
    now: deps.now,
  });
}
