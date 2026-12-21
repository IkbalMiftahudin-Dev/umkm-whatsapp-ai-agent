import type { InboundMediaDescriptor, NormalizedInboundMessage, WhatsAppProvider } from '@umkm/shared';

export interface DownloadedMedia {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
}

export interface SendTextParams {
  toPhone: string;
  text: string;
  /** Required for Meta Cloud API (business phone_number_id); optional for WAHA (uses session) */
  fromPhoneNumberId?: string;
}

export interface SendImageParams {
  toPhone: string;
  imageUrl: string;
  caption?: string;
  fromPhoneNumberId?: string;
}

export interface WhatsAppAdapter {
  readonly provider: WhatsAppProvider;
  parseWebhook(payload: unknown): NormalizedInboundMessage[];
  sendText(params: SendTextParams): Promise<void>;
  sendImage(params: SendImageParams): Promise<void>;
  downloadMedia(media: InboundMediaDescriptor): Promise<DownloadedMedia>;
}
