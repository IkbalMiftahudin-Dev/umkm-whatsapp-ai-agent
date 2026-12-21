import {
  normalizeWhatsAppPhone,
  type InboundMediaDescriptor,
  type InboundMessageType,
  type NormalizedInboundMessage,
} from '@umkm/shared';
import { normalizeMimeType, validateMediaConstraints } from './media.js';
import type { DownloadedMedia, SendImageParams, SendTextParams, WhatsAppAdapter } from './types.js';

interface WahaWebhookPayload {
  event?: string;
  session?: string;
  me?: {
    id?: string;
  };
  payload?: {
    id?: string;
    timestamp?: number;
    from?: string;
    fromMe?: boolean;
    body?: string;
    hasMedia?: boolean;
    mediaUrl?: string;
    media?: {
      url?: string;
      mimetype?: string;
      filename?: string;
    };
    _data?: {
      notifyName?: string;
    };
  };
}

export interface WahaAdapterConfig {
  baseUrl: string;
  apiKey?: string;
  defaultSession?: string;
  fetchImpl?: typeof fetch;
}

export class WahaWhatsAppAdapter implements WhatsAppAdapter {
  public readonly provider = 'waha' as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly defaultSession: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: WahaAdapterConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.defaultSession = config.defaultSession ?? 'default';
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public parseWebhook(payload: unknown): NormalizedInboundMessage[] {
    const data = payload as WahaWebhookPayload | null | undefined;
    if (!data || data.event !== 'message' || !data.payload) {
      return [];
    }

    const msg = data.payload;
    // Ignore outbound messages sent by the bot itself to prevent infinite loops
    if (msg.fromMe === true || !msg.id || !msg.from) {
      return [];
    }

    // Ignore group chats and WhatsApp status broadcasts
    if (msg.from.endsWith('@g.us') || msg.from === 'status@broadcast') {
      return [];
    }

    let senderPhone: string;
    try {
      senderPhone = normalizeWhatsAppPhone(msg.from);
    } catch {
      return [];
    }

    const session = data.session ?? this.defaultSession;
    const receiverPhoneId = `waha-${session}-session`;
    let receiverPhone: string | undefined;
    if (data.me?.id) {
      try {
        receiverPhone = normalizeWhatsAppPhone(data.me.id);
      } catch {
        receiverPhone = undefined;
      }
    }

    const mediaUrl = msg.media?.url ?? msg.mediaUrl;
    const rawMime = msg.media?.mimetype;
    const type = inferWahaMessageType(msg.hasMedia, rawMime, msg.body);

    const media: InboundMediaDescriptor | undefined =
      msg.hasMedia && mediaUrl
        ? {
            mediaUrl,
            mimeType: rawMime,
            fileName: msg.media?.filename,
          }
        : undefined;

    return [
      {
        provider: this.provider,
        messageId: msg.id,
        receiverPhoneId,
        receiverPhone,
        senderPhone,
        senderName: msg._data?.notifyName,
        timestamp: msg.timestamp ?? Math.floor(Date.now() / 1000),
        type,
        text: msg.body?.trim() || undefined,
        media,
      },
    ];
  }

  public async sendText(params: SendTextParams): Promise<void> {
    const to = normalizeWhatsAppPhone(params.toPhone);
    const res = await this.fetchImpl(`${this.baseUrl}/api/sendText`, {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({
        session: this.defaultSession,
        chatId: `${to}@c.us`,
        text: params.text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`WAHA sendText gagal (${res.status}): ${errText}`);
    }
  }

  public async sendImage(params: SendImageParams): Promise<void> {
    const to = normalizeWhatsAppPhone(params.toPhone);
    const res = await this.fetchImpl(`${this.baseUrl}/api/sendImage`, {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({
        session: this.defaultSession,
        chatId: `${to}@c.us`,
        file: { url: params.imageUrl },
        ...(params.caption ? { caption: params.caption } : {}),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`WAHA sendImage gagal (${res.status}): ${errText}`);
    }
  }

  public async downloadMedia(media: InboundMediaDescriptor): Promise<DownloadedMedia> {
    if (!media.mediaUrl) {
      throw new Error('mediaUrl wajib ada untuk mengunduh media dari WAHA.');
    }

    const res = await this.fetchImpl(media.mediaUrl, {
      headers: this.buildHeaders(false),
    });

    if (!res.ok) {
      throw new Error(`Gagal mengunduh file media WAHA (${res.status}).`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const rawMime = media.mimeType ?? res.headers.get('content-type') ?? '';
    const mimeType = validateMediaConstraints(rawMime, buffer.byteLength);

    return { buffer, mimeType, sizeBytes: buffer.byteLength };
  }

  private buildHeaders(withJsonContentType: boolean): Record<string, string> {
    const headers: Record<string, string> = {};
    if (withJsonContentType) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.apiKey) {
      headers['X-Api-Key'] = this.apiKey;
    }
    return headers;
  }
}

function inferWahaMessageType(
  hasMedia: boolean | undefined,
  rawMime: string | undefined,
  body: string | undefined,
): InboundMessageType {
  if (hasMedia) {
    const mime = rawMime ? normalizeMimeType(rawMime) : '';
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime) return 'document';
    return 'unknown';
  }
  return body && body.trim().length > 0 ? 'text' : 'unknown';
}
