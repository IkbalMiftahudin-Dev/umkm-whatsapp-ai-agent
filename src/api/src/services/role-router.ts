import { normalizeWhatsAppPhone, type TenantUser } from '@umkm/shared';
import { getSupabaseAdmin } from '../lib/supabase.js';

export type AgentMode = 'owner' | 'customer';

export type ResolvedSenderRole =
  | { mode: 'owner'; tenantUser: TenantUser }
  | { mode: 'customer'; tenantUser: null };

export type RoleRouterFn = (tenantId: string, senderPhone: string) => Promise<ResolvedSenderRole>;

/**
 * Checks whether the normalized sender phone number is whitelisted in `tenant_users`
 * for the given backend-resolved `tenant_id`.
 * - Whitelisted (owner/staff) -> Owner Agent
 * - Not whitelisted           -> Customer Agent
 */
export async function resolveSenderRole(
  tenantId: string,
  senderPhone: string,
): Promise<ResolvedSenderRole> {
  const normalizedPhone = normalizeWhatsAppPhone(senderPhone);
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from('tenant_users')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('phone_number', normalizedPhone)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memeriksa whitelist tenant_users: ${error.message}`);
  }

  if (data) {
    return {
      mode: 'owner',
      tenantUser: data as TenantUser,
    };
  }

  return {
    mode: 'customer',
    tenantUser: null,
  };
}
