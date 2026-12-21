export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Strips MIME parameters such as `; codecs=opus` (common in WhatsApp voice notes).
 */
export function normalizeMimeType(rawMime: string): string {
  return (rawMime.split(';')[0] ?? '').trim().toLowerCase();
}

export function validateMediaConstraints(rawMimeType: string, sizeBytes: number): string {
  const mimeType = normalizeMimeType(rawMimeType);

  if (ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    if (sizeBytes > MAX_IMAGE_BYTES) {
      throw new Error(`Ukuran gambar melebihi batas maksimal 10 MB (${sizeBytes} bytes).`);
    }
    return mimeType;
  }

  if (ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
    if (sizeBytes > MAX_AUDIO_BYTES) {
      throw new Error(`Ukuran audio melebihi batas maksimal 15 MB (${sizeBytes} bytes).`);
    }
    return mimeType;
  }

  throw new Error(`Tipe media tidak didukung: "${rawMimeType}".`);
}
