import type { CoreTool } from 'ai';
import type { DebouncedMessageBatch, Tenant, WhatsAppProvider } from '@umkm/shared';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { SupabaseChatMemoryStore, type ChatMemoryStore } from '../services/chat-memory.js';
import { resolveSenderRole, type AgentMode, type RoleRouterFn } from '../services/role-router.js';
import { createWhatsAppAdapter } from '../whatsapp/factory.js';
import type { DownloadedMedia, WhatsAppAdapter } from '../whatsapp/types.js';
import { runAgentLlm, type RunAgentLlmFn } from './llm-runner.js';
import { buildCustomerSystemPrompt, buildOwnerSystemPrompt } from './prompts.js';
import { createUmkmToolsForContext } from './tools/index.js';

export type TenantByIdResolver = (tenantId: string) => Promise<Tenant | null>;

export interface ToolRegistryContext {
  tenant: Tenant;
  mode: AgentMode;
  sessionId: string;
  senderPhone: string;
  senderName?: string;
  adapter?: WhatsAppAdapter;
}

export type ToolFactoryFn = (ctx: ToolRegistryContext) => Record<string, CoreTool>;

export interface AgentOrchestratorDependencies {
  resolveTenantById?: TenantByIdResolver;
  resolveRole?: RoleRouterFn;
  memoryStore?: ChatMemoryStore;
  getAdapter?: (provider: WhatsAppProvider) => WhatsAppAdapter;
  runLlm?: RunAgentLlmFn;
  getToolsForContext?: ToolFactoryFn;
  historyLimit?: number;
  now?: () => Date;
}

export interface OrchestrationOutcome {
  status: 'replied' | 'skipped_handover' | 'skipped_no_tenant' | 'skipped_empty';
  mode?: AgentMode;
  replyText?: string;
}

async function defaultResolveTenantById(tenantId: string): Promise<Tenant | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .eq('id', tenantId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal lookup tenant by id: ${error.message}`);
  }
  return (data as Tenant | null) ?? null;
}

export class AgentOrchestrator {
  private readonly resolveTenantById: TenantByIdResolver;
  private readonly resolveRole: RoleRouterFn;
  private readonly memoryStore: ChatMemoryStore;
  private readonly getAdapter: (provider: WhatsAppProvider) => WhatsAppAdapter;
  private readonly runLlm: RunAgentLlmFn;
  private readonly getToolsForContext: ToolFactoryFn;
  private readonly historyLimit: number;
  private readonly now: () => Date;

  constructor(deps: AgentOrchestratorDependencies = {}) {
    this.resolveTenantById = deps.resolveTenantById ?? defaultResolveTenantById;
    this.resolveRole = deps.resolveRole ?? resolveSenderRole;
    this.memoryStore = deps.memoryStore ?? new SupabaseChatMemoryStore();
    this.getAdapter = deps.getAdapter ?? ((provider) => createWhatsAppAdapter(provider));
    this.runLlm = deps.runLlm ?? runAgentLlm;
    this.getToolsForContext =
      deps.getToolsForContext ??
      ((ctx) =>
        createUmkmToolsForContext(ctx, {
          memoryStore: this.memoryStore,
          now: this.now,
        }));
    this.historyLimit = deps.historyLimit ?? 10;
    this.now = deps.now ?? (() => new Date());
  }

  public async handleDebouncedBatch(batch: DebouncedMessageBatch): Promise<OrchestrationOutcome> {
    if (!batch.combinedText.trim() && batch.mediaItems.length === 0) {
      return { status: 'skipped_empty' };
    }

    const tenant = await this.resolveTenantById(batch.tenantId);
    if (!tenant) {
      console.warn(`[AgentOrchestrator] Tenant tidak ditemukan/nonaktif: ${batch.tenantId}`);
      return { status: 'skipped_no_tenant' };
    }

    // 1. Resolve session & dual-mode role strictly using backend tenant_id
    const [session, roleResult] = await Promise.all([
      this.memoryStore.getOrCreateSession(tenant.id, batch.senderPhone),
      this.resolveRole(tenant.id, batch.senderPhone),
    ]);

    // 2. Load recent short-term memory BEFORE appending current message
    const recentHistory = await this.memoryStore.getRecentMessages(
      tenant.id,
      session.id,
      this.historyLimit,
    );

    // 3. Persist inbound user message for audit & memory
    const userLogContent =
      batch.combinedText.trim() || `[Media diterima: ${batch.mediaItems.length} lampiran]`;
    const firstMediaUrl = batch.mediaItems[0]?.mediaUrl ?? null;

    await this.memoryStore.appendMessage({
      tenantId: tenant.id,
      sessionId: session.id,
      senderType: 'user',
      content: userLogContent,
      mediaUrl: firstMediaUrl,
    });

    // 4. Human Handover guard (applies to Customer Agent sessions)
    if (roleResult.mode === 'customer' && session.is_human_handover) {
      console.log(
        `[AgentOrchestrator] Session in human handover mode — AI reply suppressed (tenant=${tenant.id}, phone=${batch.senderPhone})`,
      );
      return { status: 'skipped_handover', mode: 'customer' };
    }

    // 5. Download inbound multimodal attachments (receipts, transfer proofs, voice notes)
    const adapter = this.getAdapter(batch.provider);
    const downloadedMedia: DownloadedMedia[] = [];
    for (const mediaDesc of batch.mediaItems) {
      try {
        const downloaded = await adapter.downloadMedia(mediaDesc);
        downloadedMedia.push(downloaded);
      } catch (err) {
        console.warn('[AgentOrchestrator] Gagal mengunduh media lampiran:', err);
      }
    }

    // 6. Build role-specific system prompt (with WIB timestamp) & server-bound tools
    const currentNow = this.now();
    const systemPrompt =
      roleResult.mode === 'owner'
        ? buildOwnerSystemPrompt(
            tenant,
            roleResult.tenantUser.full_name,
            roleResult.tenantUser.role,
            currentNow,
          )
        : buildCustomerSystemPrompt(tenant, currentNow);

    const tools = this.getToolsForContext({
      tenant,
      mode: roleResult.mode,
      sessionId: session.id,
      senderPhone: batch.senderPhone,
      senderName: batch.senderName,
      adapter,
    });

    // 7. Invoke Gemini 2.5 Flash via Vercel AI SDK
    const llmResult = await this.runLlm({
      system: systemPrompt,
      historyMessages: recentHistory,
      currentUserText: batch.combinedText,
      downloadedMedia,
      tools,
    });

    // 8. Persist assistant reply & send back via WhatsApp Gateway
    await this.memoryStore.appendMessage({
      tenantId: tenant.id,
      sessionId: session.id,
      senderType: 'assistant',
      content: llmResult.replyText,
    });

    await adapter.sendText({
      toPhone: batch.senderPhone,
      text: llmResult.replyText,
      fromPhoneNumberId: tenant.wa_phone_number_id,
    });

    return {
      status: 'replied',
      mode: roleResult.mode,
      replyText: llmResult.replyText,
    };
  }
}
