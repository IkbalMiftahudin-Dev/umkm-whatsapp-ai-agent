import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, validateMediaConstraints } from './media.js';
import { MetaWhatsAppAdapter } from './meta-adapter.js';
import { WahaWhatsAppAdapter } from './waha-adapter.js';

describe('MetaWhatsAppAdapter.parseWebhook', () => {
  const adapter = new MetaWhatsAppAdapter({ accessToken: 'test-token' });

  it('parses text and image messages with normalized E.164 phone numbers', () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: {
                  phone_number_id: '100200300',
                  display_phone_number: '+62 811-1000-222',
                },
                contacts: [
                  {
                    wa_id: '6281234567890',
                    profile: { name: 'Budi' },
                  },
                ],
                messages: [
                  {
                    id: 'wamid.1',
                    from: '6281234567890',
                    timestamp: '1734740000',
                    type: 'text',
                    text: { body: 'Halo kak, kopi susu ready?' },
                  },
                  {
                    id: 'wamid.2',
                    from: '6281234567890',
                    timestamp: '1734740002',
                    type: 'image',
                    image: {
                      id: 'media-99',
                      mime_type: 'image/jpeg',
                      caption: 'Ini struk belanja hari ini',
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const messages = adapter.parseWebhook(payload);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      provider: 'meta_cloud',
      messageId: 'wamid.1',
      receiverPhoneId: '100200300',
      receiverPhone: '628111000222',
      senderPhone: '6281234567890',
      senderName: 'Budi',
      type: 'text',
      text: 'Halo kak, kopi susu ready?',
    });
    expect(messages[1]).toMatchObject({
      messageId: 'wamid.2',
      type: 'image',
      text: 'Ini struk belanja hari ini',
      media: { mediaId: 'media-99', mimeType: 'image/jpeg' },
    });
  });
});

describe('WahaWhatsAppAdapter.parseWebhook', () => {
  const adapter = new WahaWhatsAppAdapter({ baseUrl: 'http://localhost:3001' });

  it('parses inbound WAHA text message and normalizes JID', () => {
    const messages = adapter.parseWebhook({
      event: 'message',
      session: 'default',
      me: { id: '628111000222@c.us' },
      payload: {
        id: 'waha-msg-1',
        timestamp: 1734740010,
        from: '6281234567890@c.us',
        fromMe: false,
        body: 'Beli gula aren 50rb tunai',
        _data: { notifyName: 'Budi Santoso' },
      },
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      provider: 'waha',
      messageId: 'waha-msg-1',
      receiverPhoneId: 'waha-default-session',
      receiverPhone: '628111000222',
      senderPhone: '6281234567890',
      senderName: 'Budi Santoso',
      type: 'text',
      text: 'Beli gula aren 50rb tunai',
    });
  });

  it('ignores fromMe=true and group chat messages', () => {
    expect(
      adapter.parseWebhook({
        event: 'message',
        session: 'default',
        payload: { id: 'm1', from: '6281234567890@c.us', fromMe: true, body: 'echo' },
      }),
    ).toHaveLength(0);

    expect(
      adapter.parseWebhook({
        event: 'message',
        session: 'default',
        payload: { id: 'm2', from: '1203630000@g.us', fromMe: false, body: 'group msg' },
      }),
    ).toHaveLength(0);
  });
});

describe('validateMediaConstraints', () => {
  it('accepts allowed image and audio MIME types including codec parameters', () => {
    expect(validateMediaConstraints('image/jpeg', 1024)).toBe('image/jpeg');
    expect(validateMediaConstraints('audio/ogg; codecs=opus', 2048)).toBe('audio/ogg');
  });

  it('rejects unsupported MIME types or oversized files', () => {
    expect(() => validateMediaConstraints('application/x-msdownload', 100)).toThrow();
    expect(() => validateMediaConstraints('image/png', MAX_IMAGE_BYTES + 1)).toThrow();
  });
});
