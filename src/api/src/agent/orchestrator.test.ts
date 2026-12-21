import type {
  ChatMessage,
  ChatSession,
  DebouncedMessageBatch,
  Tenant,
  TenantUser,
} from '@umkm/shared';
import { describe, expect, it, vi } from 'vitest';
import type { ChatMemoryStore } from '../services/chat-memory.js';
import type { WhatsAppAdapter } from '../whatsapp/types.js';
import { AgentOrchestrator } from './orchestrator.js';

const MOCK_TENANT: Tenant = {
  id: '11111111-1111-4111-8111-111111111111',
  business_name: 'Warung Kopi Santai',
  wa_phone_number_id: 'waha-default-session',
  wa_display_number: '628111000222',
  qris_image_url: null,
  bot_persona: 'Ramah dan sopan',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

const MOCK_OWNER: TenantUser = {
  id: '22222222-2222-4222-8222-222222222222',
  tenant_id: MOCK_TENANT.id,
  phone_number: '6281234567890',
  full_name: 'Budi Santoso',
  role: 'owner',
  created_at: '2026-01-01T00:00:00Z',
};

function createInMemoryChatStore(initialHandover = false): {
  store: ChatMemoryStore;
  messages: ChatMessage[];
} {
  const messages: ChatMessage[] = [];
  const session: ChatSession = {
    id: 'session-1',
    tenant_id: MOCK_TENANT.id,
    contact_phone: '6289999999999',
    is_human_handover: initialHandover,
    handover_reason: initialHandover ? 'Pelanggan komplain' : null,
    last_message_at: '2026-12-21T00:00:00Z',
  };

  const store: ChatMemoryStore = {
    getOrCreateSession: async (_tenantId, contactPhone) => ({
      ...session,
      contact_phone: contactPhone,
    }),
    setHumanHandover: async (_tenantId, _sessionId, enabled, reason) => {
      session.is_human_handover = enabled;
      session.handover_reason = reason ?? null;
    },
    getRecentMessages: async () => [...messages],
    appendMessage: async (params) => {
      const msg: ChatMessage = {
        id: `msg-${messages.length + 1}`,
        tenant_id: params.tenantId,
        session_id: params.sessionId,
        sender_type: params.senderType,
        content: params.content,
        media_url: params.mediaUrl ?? null,
        created_at: new Date().toISOString(),
      };
      messages.push(msg);
      return msg;
    },
  };

  return { store, messages };
}

function createMockAdapter(): WhatsAppAdapter & {
  sentTexts: Array<{ toPhone: string; text: string }>;
} {
  const sentTexts: Array<{ toPhone: string; text: string }> = [];
  return {
    provider: 'waha',
    sentTexts,
    parseWebhook: () => [],
    sendText: async (params) => {
      sentTexts.push({ toPhone: params.toPhone, text: params.text });
    },
    sendImage: async () => {},
    downloadMedia: async () => ({
      buffer: Buffer.from('fake-receipt-image'),
      mimeType: 'image/jpeg',
      sizeBytes: 18,
    }),
  };
}

describe('AgentOrchestrator', () => {
  it('routes whitelisted owner to Owner Agent with multimodal media and sends reply', async () => {
    const { store, messages } = createInMemoryChatStore(false);
    const adapter = createMockAdapter();
    const runLlm = vi.fn(async (params) => {
      expect(params.system).toContain('Budi Santoso');
      expect(params.system).toContain('MODE PEMILIK');
      expect(params.downloadedMedia).toHaveLength(1);
      return { replyText: 'Draft pengeluaran Rp 50.000 sudah dicatat. Balas YA untuk konfirmasi.', stepsCount: 1 };
    });

    const orchestrator = new AgentOrchestrator({
      resolveTenantById: async () => MOCK_TENANT,
      resolveRole: async () => ({ mode: 'owner', tenantUser: MOCK_OWNER }),
      memoryStore: store,
      getAdapter: () => adapter,
      runLlm,
    });

    const batch: DebouncedMessageBatch = {
      tenantId: MOCK_TENANT.id,
      provider: 'waha',
      senderPhone: '6281234567890',
      senderName: 'Budi Santoso',
      combinedText: 'Catat belanja gula aren 50rb',
      messages: [],
      mediaItems: [{ mediaUrl: 'http://localhost:3001/media/receipt.jpg', mimeType: 'image/jpeg' }],
    };

    const outcome = await orchestrator.handleDebouncedBatch(batch);

    expect(outcome.status).toBe('replied');
    expect(outcome.mode).toBe('owner');
    expect(runLlm).toHaveBeenCalledTimes(1);
    expect(adapter.sentTexts).toHaveLength(1);
    expect(adapter.sentTexts[0]?.toPhone).toBe('6281234567890');
    expect(messages).toHaveLength(2);
    expect(messages[0]?.sender_type).toBe('user');
    expect(messages[1]?.sender_type).toBe('assistant');
  });

  it('suppresses AI reply when Customer session is in human handover mode', async () => {
    const { store, messages } = createInMemoryChatStore(true);
    const adapter = createMockAdapter();
    const runLlm = vi.fn(async () => ({ replyText: 'should not be called', stepsCount: 1 }));

    const orchestrator = new AgentOrchestrator({
      resolveTenantById: async () => MOCK_TENANT,
      resolveRole: async () => ({ mode: 'customer', tenantUser: null }),
      memoryStore: store,
      getAdapter: () => adapter,
      runLlm,
    });

    const batch: DebouncedMessageBatch = {
      tenantId: MOCK_TENANT.id,
      provider: 'waha',
      senderPhone: '6289999999999',
      combinedText: 'Halo admin, pesanan saya belum sampai',
      messages: [],
      mediaItems: [],
    };

    const outcome = await orchestrator.handleDebouncedBatch(batch);

    expect(outcome.status).toBe('skipped_handover');
    expect(outcome.mode).toBe('customer');
    expect(runLlm).not.toHaveBeenCalled();
    expect(adapter.sentTexts).toHaveLength(0);
    // User message is still persisted for admin audit trail
    expect(messages).toHaveLength(1);
    expect(messages[0]?.sender_type).toBe('user');
  });
});
