import { z } from 'zod';

export const uuidSchema = z.string().uuid();

/** E.164 WhatsApp phone number without leading '+' (e.g. 6281234567890) */
export const waPhoneSchema = z
  .string()
  .regex(/^[1-9][0-9]{7,14}$/, 'Nomor WhatsApp harus dalam format E.164 tanpa tanda + (contoh: 6281234567890)');

/** Whole Rupiah (IDR) amount without decimals, aligned with PostgreSQL BIGINT */
export const idrAmountSchema = z.number().int().nonnegative();
export const positiveIdrAmountSchema = z.number().int().positive();

export const userRoleSchema = z.enum(['owner', 'staff']);
export const orderStatusSchema = z.enum(['draft', 'pending_payment', 'paid', 'cancelled']);
export const trxTypeSchema = z.enum(['IN', 'OUT']);
export const trxStatusSchema = z.enum(['draft', 'confirmed', 'void']);
export const chatSenderTypeSchema = z.enum(['user', 'assistant', 'tool']);
