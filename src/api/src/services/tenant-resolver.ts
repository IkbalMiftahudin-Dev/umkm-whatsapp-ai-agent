import type { Tenant } from '@umkm/shared';
import { getSupabaseAdmin } from '../lib/supabase.js';

export interface TenantLookupParams {
  receiverPhoneId: string;
  receiverPhone?: string;
}

export type TenantResolver = (params: TenantLookupParams) => Promise<Tenant | null>;

/**
 * Resolves the active UMKM tenant purely from backend webhook receiver metadata.
 * `tenant_id` is NEVER taken from LLM or user prompt input.
 */
export async function resolveTenantByReceiver(params: TenantLookupParams): Promise<Tenant | null> {
  const supabase = getSupabaseAdmin();

  const { data: byPhoneId, error: idError } = await supabase
    .from('tenants')
    .select('*')
    .eq('wa_phone_number_id', params.receiverPhoneId)
    .eq('is_active', true)
    .maybeSingle();

  if (idError) {
    throw new Error(`Gagal lookup tenant by wa_phone_number_id: ${idError.message}`);
  }
  if (byPhoneId) {
    return byPhoneId as Tenant;
  }

  if (!params.receiverPhone) {
    return null;
  }

  const { data: byDisplayPhone, error: phoneError } = await supabase
    .from('tenants')
    .select('*')
    .eq('wa_display_number', params.receiverPhone)
    .eq('is_active', true)
    .maybeSingle();

  if (phoneError) {
    throw new Error(`Gagal lookup tenant by wa_display_number: ${phoneError.message}`);
  }

  return (byDisplayPhone as Tenant | null) ?? null;
}
