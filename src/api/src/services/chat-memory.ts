import {
  normalizeWhatsAppPhone,
  type ChatMessage,
  type ChatSenderType,
  type ChatSession,
} from '@umkm/shared';
import { getSupabaseAdmin } from '../lib/supabase.js';

export interface AppendMessageParams {
  tenantId: string;
  sessionId: string;
  senderType: ChatSenderType;
  content: string;
  mediaUrl?: string | null;
}

export interface ChatMemoryStore {
  getOrCreateSession(tenantId: string, contactPhone: string): Promise<ChatSession>;
  setHumanHandover(
    tenantId: string,
    sessionId: string,
    enabled: boolean,
    reason?: string | null,
  ): Promise<void>;
  getRecentMessages(tenantId: string, sessionId: string, limit?: number): Promise<ChatMessage[]>;
  appendMessage(params: AppendMessageParams): Promise<ChatMessage>;
}

export class SupabaseChatMemoryStore implements ChatMemoryStore {
  public async getOrCreateSession(tenantId: string, contactPhone: string): Promise<ChatSession> {
    const normalizedPhone = normalizeWhatsAppPhone(contactPhone);
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('chat_sessions')
      .upsert(
        {
          tenant_id: tenantId,
          contact_phone: normalizedPhone,
          last_message_at: new Date().toISOString(),
        },
        {
          onConflict: 'tenant_id,contact_phone',
        },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal mengambil/membuat chat_sessions: ${error?.message ?? 'no data'}`);
    }

    return data as ChatSession;
  }

  public async setHumanHandover(
    tenantId: string,
    sessionId: string,
    enabled: boolean,
    reason?: string | null,
  ): Promise<void> {
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from('chat_sessions')
      .update({
        is_human_handover: enabled,
        handover_reason: enabled ? (reason ?? null) : null,
      })
      .eq('id', sessionId)
      .eq('tenant_id', tenantId);

    if (error) {
      throw new Error(`Gagal mengubah status human handover: ${error.message}`);
    }
  }

  public async getRecentMessages(
    tenantId: string,
    sessionId: string,
    limit = 10,
  ): Promise<ChatMessage[]> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`Gagal mengambil riwayat chat_messages: ${error.message}`);
    }

    // Return in chronological order (oldest -> newest) for LLM context
    return ((data ?? []) as ChatMessage[]).reverse();
  }

  public async appendMessage(params: AppendMessageParams): Promise<ChatMessage> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('chat_messages')
      .insert({
        tenant_id: params.tenantId,
        session_id: params.sessionId,
        sender_type: params.senderType,
        content: params.content,
        media_url: params.mediaUrl ?? null,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal menyimpan chat_messages: ${error?.message ?? 'no data'}`);
    }

    return data as ChatMessage;
  }
}
