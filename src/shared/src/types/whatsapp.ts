export type WhatsAppProvider = 'meta_cloud' | 'waha';

export type InboundMessageType = 'text' | 'image' | 'audio' | 'document' | 'unknown';

export interface InboundMediaDescriptor {
  mediaId?: string;
  mediaUrl?: string;
  mimeType?: string;
  fileName?: string;
}

export interface NormalizedInboundMessage {
  provider: WhatsAppProvider;
  messageId: string;
  /** Provider-specific receiver identifier (e.g. Meta phone_number_id or WAHA session id) */
  receiverPhoneId: string;
  /** Normalized E.164 without '+' when available */
  receiverPhone?: string;
  /** Normalized E.164 without '+' */
  senderPhone: string;
  senderName?: string;
  /** UNIX timestamp in seconds */
  timestamp: number;
  type: InboundMessageType;
  text?: string;
  media?: InboundMediaDescriptor;
}

export interface DebouncedMessageBatch {
  tenantId: string;
  provider: WhatsAppProvider;
  senderPhone: string;
  senderName?: string;
  combinedText: string;
  messages: NormalizedInboundMessage[];
  mediaItems: InboundMediaDescriptor[];
}
