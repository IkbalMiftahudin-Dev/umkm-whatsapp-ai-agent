const E164_NO_PLUS_REGEX = /^[1-9][0-9]{7,14}$/;

/**
 * Normalizes a WhatsApp phone number (local Indonesian, formatted, or WAHA JID)
 * into E.164 digits without a leading '+' (e.g. "6281234567890").
 */
export function normalizeWhatsAppPhone(raw: string, defaultCountryCode = '62'): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Nomor WhatsApp tidak boleh kosong.');
  }

  // Strip WAHA / WhatsApp JID suffix (e.g. "6281234567890@c.us" or "@s.whatsapp.net")
  const withoutJid = trimmed.includes('@') ? (trimmed.split('@')[0] ?? '') : trimmed;

  // Keep digits only
  let digits = withoutJid.replace(/\D/g, '');

  // Convert local Indonesian format (08xx... -> 628xx...)
  if (digits.startsWith('0')) {
    digits = `${defaultCountryCode}${digits.slice(1)}`;
  }

  if (!E164_NO_PLUS_REGEX.test(digits)) {
    throw new Error(`Format nomor WhatsApp tidak valid: "${raw}"`);
  }

  return digits;
}
