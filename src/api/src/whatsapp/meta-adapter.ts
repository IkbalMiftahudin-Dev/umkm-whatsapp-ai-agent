import {
  normalizeWhatsAppPhone,
  type InboundMediaDescriptor,
  type InboundMessageType,
  type NormalizedInboundMessage,
} from '@umkm/shared';
import { validateMediaConstraints } from './media.js';
import type { DownloadedMedia, SendImageParams, SendTextParams, WhatsAppAdapter } from './types.js';

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          wa_id?: string;
          profile?: { name?: string };
        }>;
        messages?: Array<{
          id?: string;
          from?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          image?: { id?: string; mime_type?: string; caption?: string };
          audio?: { id?: string; mime_type?: string };
          document?: { id?: string; mime_type?: string; filename?: string; caption?: string };
        }>;
      };
    }>;
  }>;
}

export interface MetaAdapterConfig {
  accessToken: string;
  apiVersion?: string;
  fetchImpl?: typeof fetch;
}

export class MetaWhatsAppAdapter implements WhatsAppAdapter {
  public readonly provider = 'meta_cloud' as const;
  private readonly accessToken: string;
  private readonly apiVersion: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: MetaAdapterConfig) {
    this.accessToken = config.accessToken;
    this.apiVersion = config.apiVersion ?? 'v21.0';
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public parseWebhook(payload: unknown): NormalizedInboundMessage[] {
    const body = payload as MetaWebhookPayload | null | undefined;
    if (!body?.entry || !Array.isArray(body.entry)) {
      return [];
    }

    const results: NormalizedInboundMessage[] = [];

    for (const entry of body.entry) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!phoneNumberId || !value?.messages?.length) {
          continue;
        }

        const receiverPhone = value.metadata?.display_phone_number
          ? safeNormalizePhone(value.metadata.display_phone_number)
          : undefined;

        const contactNameByPhone = new Map<string, string>();
        for (const contact of value.contacts ?? []) {
          if (contact.wa_id && contact.profile?.name) {
            const normalized = safeNormalizePhone(contact.wa_id);
            if (normalized) {
              contactNameByPhone.set(normalized, contact.profile.name);
            }
          }
        }

        for (const msg of value.messages) {
          if (!msg.id || !msg.from) {
            continue;
          }

          const senderPhone = safeNormalizePhone(msg.from);
          if (!senderPhone) {
            continue;
          }

          const mappedType = mapMetaType(msg.type);
          let text: string | undefined;
          let media: InboundMediaDescriptor | undefined;

          if (mappedType === 'text') {
            text = msg.text?.body?.trim() || undefined;
          } else if (mappedType === 'image' && msg.image?.id) {
            text = msg.image.caption?.trim() || undefined;
            media = {
              mediaId: msg.image.id,
              mimeType: msg.image.mime_type,
            };
          } else if (mappedType === 'audio' && msg.audio?.id) {
            media = {
              mediaId: msg.audio.id,
              mimeType: msg.audio.mime_type,
            };
          } else if (mappedType === 'document' && msg.document?.id) {
            text = msg.document.caption?.trim() || undefined;
            media = {
              mediaId: msg.document.id,
              mimeType: msg.document.mime_type,
              fileName: msg.document.filename,
            };
          }

          results.push({
            provider: this.provider,
            messageId: msg.id,
            receiverPhoneId: phoneNumberId,
            receiverPhone,
            senderPhone,
            senderName: contactNameByPhone.get(senderPhone),
            timestamp: Number(msg.timestamp ?? Math.floor(Date.now() / 1000)),
            type: mappedType,
            text,
            media,
          });
        }
      }
    }

    return results;
  }

  public async sendText(params: SendTextParams): Promise<void> {
    if (!params.fromPhoneNumberId) {
      throw new Error('fromPhoneNumberId wajib diisi untuk Meta WhatsApp Cloud API.');
    }

    const to = normalizeWhatsAppPhone(params.toPhone);
    const url = `https://graph.facebook.com/${this.apiVersion}/${params.fromPhoneNumberId}/messages`;

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: params.text },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Meta sendText gagal (${res.status}): ${errText}`);
    }
  }

  public async sendImage(params: SendImageParams): Promise<void> {
    if (!params.fromPhoneNumberId) {
      throw new Error('fromPhoneNumberId wajib diisi untuk Meta WhatsApp Cloud API.');
    }

    const to = normalizeWhatsAppPhone(params.toPhone);
    const url = `https://graph.facebook.com/${this.apiVersion}/${params.fromPhoneNumberId}/messages`;

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'image',
        image: {
          link: params.imageUrl,
          ...(params.caption ? { caption: params.caption } : {}),
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Meta sendImage gagal (${res.status}): ${errText}`);
    }
  }

  public async downloadMedia(media: InboundMediaDescriptor): Promise<DownloadedMedia> {
    if (!media.mediaId) {
      throw new Error('mediaId wajib ada untuk mengunduh media dari Meta Cloud API.');
    }

    // Step 1: Resolve temporary download URL from Meta Graph API
    const metaRes = await this.fetchImpl(
      `https://graph.facebook.com/${this.apiVersion}/${media.mediaId}`,
      {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      },
    );

    if (!metaRes.ok) {
      throw new Error(`Gagal mengambil metadata media Meta (${metaRes.status}).`);
    }

    const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
    if (!metaJson.url) {
      throw new Error('URL unduhan media Meta tidak ditemukan.');
    }

    // Step 2: Download binary media with Bearer token
    const binRes = await this.fetchImpl(metaJson.url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });

    if (!binRes.ok) {
      throw new Error(`Gagal mengunduh file media Meta (${binRes.status}).`);
    }

    const arrayBuffer = await binRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const rawMime = metaJson.mime_type ?? media.mimeType ?? binRes.headers.get('content-type') ?? '';
    const mimeType = validateMediaConstraints(rawMime, buffer.byteLength);

    return { buffer, mimeType, sizeBytes: buffer.byteLength };
  }
}

function mapMetaType(type: string | undefined): InboundMessageType {
  if (type === 'text' || type === 'image' || type === 'audio' || type === 'document') {
    return type;
  }
  return 'unknown';
}

function safeNormalizePhone(raw: string): string | undefined {
  try {
    return normalizeWhatsAppPhone(raw);
  } catch {
    return undefined;
  }
}
