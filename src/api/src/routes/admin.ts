import { normalizeWhatsAppPhone, type Tenant } from '@umkm/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { AgentOrchestrator } from '../agent/orchestrator.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import type { WhatsAppAdapter } from '../whatsapp/types.js';

export type AdminTenantResolver = () => Promise<Tenant | null>;

export interface AdminRouterDependencies {
  resolveActiveTenant?: AdminTenantResolver;
}

const createProductSchema = z.object({
  sku: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(1).max(150),
  category: z.string().trim().max(80).optional().nullable(),
  price_idr: z.coerce.number().int().min(0),
  stock: z.coerce.number().int().min(0).default(0),
  description: z.string().trim().optional().nullable(),
  is_active: z.boolean().default(true),
});

const updateProductSchema = createProductSchema.partial();

const importProductsSchema = z.object({
  items: z.array(createProductSchema).min(1).max(500),
});

const createTransactionSchema = z.object({
  type: z.enum(['IN', 'OUT']),
  category: z.string().trim().min(1).max(80),
  amount_idr: z.coerce.number().int().min(1),
  payment_method: z.string().trim().min(1).max(50).default('TUNAI'),
  description: z.string().trim().min(1),
  status: z.enum(['draft', 'confirmed', 'void']).default('confirmed'),
  transaction_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const updateTransactionSchema = createTransactionSchema.partial();

const updateOrderStatusSchema = z.object({
  status: z.enum(['draft', 'pending_payment', 'paid', 'cancelled']),
});

const updateSettingsSchema = z.object({
  business_name: z.string().trim().min(1).max(150).optional(),
  bot_persona: z.string().trim().min(1).optional(),
  qris_image_url: z.string().trim().url().optional().nullable().or(z.literal('')),
});

const createWhitelistSchema = z.object({
  phone_number: z.string().trim().min(6),
  full_name: z.string().trim().min(1).max(100),
  role: z.enum(['owner', 'staff']).default('owner'),
});

const updateHandoverSchema = z.object({
  is_human_handover: z.boolean(),
});

const simulatorChatSchema = z.object({
  sender_phone: z.string().trim().min(6),
  sender_name: z.string().trim().max(100).optional(),
  message: z.string().trim().min(1).max(2000),
});

async function defaultResolveActiveTenant(): Promise<Tenant | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat profil tenant aktif: ${error.message}`);
  }
  return (data as Tenant | null) ?? null;
}

export function createAdminRoutes(deps: AdminRouterDependencies = {}) {
  const router = new Hono();
  const resolveActiveTenant = deps.resolveActiveTenant ?? defaultResolveActiveTenant;

  async function requireTenant() {
    const tenant = await resolveActiveTenant();
    if (!tenant) {
      throw new Error('TENANT_NOT_FOUND');
    }
    return tenant;
  }

  // ---------------------------------------------------------------------------
  // 1. Overview Summary
  // ---------------------------------------------------------------------------
  router.get('/overview', async (c) => {
    try {
      const tenant = await requireTenant();
      const supabase = getSupabaseAdmin();

      const [productsRes, ordersRes, trxRes, handoverRes] = await Promise.all([
        supabase
          .from('products')
          .select('id, stock', { count: 'exact' })
          .eq('tenant_id', tenant.id)
          .eq('is_active', true),
        supabase
          .from('orders')
          .select('id, status')
          .eq('tenant_id', tenant.id)
          .in('status', ['draft', 'pending_payment']),
        supabase
          .from('transactions')
          .select('type, amount_idr, status')
          .eq('tenant_id', tenant.id)
          .eq('status', 'confirmed'),
        supabase
          .from('chat_sessions')
          .select('id', { count: 'exact' })
          .eq('tenant_id', tenant.id)
          .eq('is_human_handover', true),
      ]);

      let totalIn = 0n;
      let totalOut = 0n;
      for (const row of trxRes.data ?? []) {
        const amt = BigInt(row.amount_idr);
        if (row.type === 'IN') totalIn += amt;
        else totalOut += amt;
      }

      return c.json({
        tenant: {
          id: tenant.id,
          business_name: tenant.business_name,
          wa_display_number: tenant.wa_display_number,
        },
        metrics: {
          active_products: productsRes.count ?? 0,
          pending_orders: (ordersRes.data ?? []).length,
          active_handovers: handoverRes.count ?? 0,
          total_in_idr: Number(totalIn),
          total_out_idr: Number(totalOut),
          net_profit_idr: Number(totalIn - totalOut),
        },
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal memuat overview' },
        500,
      );
    }
  });

  // ---------------------------------------------------------------------------
  // 2. Product Catalog CRUD + CSV Import
  // ---------------------------------------------------------------------------
  router.get('/products', async (c) => {
    try {
      const tenant = await requireTenant();
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('tenant_id', tenant.id)
        .order('name', { ascending: true });

      if (error) return c.json({ error: error.message }, 500);
      return c.json({ data: data ?? [] });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.post('/products', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = createProductSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi produk gagal', issues: parsed.error.issues }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('products')
        .insert({
          tenant_id: tenant.id,
          sku: parsed.data.sku || null,
          name: parsed.data.name,
          category: parsed.data.category || null,
          price_idr: parsed.data.price_idr,
          stock: parsed.data.stock,
          description: parsed.data.description || null,
          is_active: parsed.data.is_active,
        })
        .select('*')
        .single();

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ data }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.patch('/products/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const parsed = updateProductSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi update produk gagal', issues: parsed.error.issues }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('products')
        .update({ ...parsed.data, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('tenant_id', tenant.id)
        .select('*')
        .maybeSingle();

      if (error) return c.json({ error: error.message }, 400);
      if (!data) return c.json({ error: 'Produk tidak ditemukan' }, 404);
      return c.json({ data });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.delete('/products/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const supabase = getSupabaseAdmin();

      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id)
        .eq('tenant_id', tenant.id);

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ deleted: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.post('/products/import', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = importProductsSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Format data CSV tidak valid', issues: parsed.error.issues }, 400);
      }

      const rows = parsed.data.items.map((item) => ({
        tenant_id: tenant.id,
        sku: item.sku || null,
        name: item.name,
        category: item.category || null,
        price_idr: item.price_idr,
        stock: item.stock,
        description: item.description || null,
        is_active: item.is_active,
        updated_at: new Date().toISOString(),
      }));

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('products')
        .upsert(rows, { onConflict: 'tenant_id,sku' })
        .select('*');

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ imported: (data ?? []).length, data: data ?? [] }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Cashbook / Transactions
  // ---------------------------------------------------------------------------
  router.get('/transactions', async (c) => {
    try {
      const tenant = await requireTenant();
      const status = c.req.query('status');
      const type = c.req.query('type');
      const supabase = getSupabaseAdmin();

      let query = supabase
        .from('transactions')
        .select('*')
        .eq('tenant_id', tenant.id)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);

      if (status && ['draft', 'confirmed', 'void'].includes(status)) {
        query = query.eq('status', status);
      }
      if (type && ['IN', 'OUT'].includes(type)) {
        query = query.eq('type', type);
      }

      const { data, error } = await query;
      if (error) return c.json({ error: error.message }, 500);
      return c.json({ data: data ?? [] });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.post('/transactions', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = createTransactionSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi transaksi gagal', issues: parsed.error.issues }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('transactions')
        .insert({
          tenant_id: tenant.id,
          type: parsed.data.type,
          category: parsed.data.category,
          amount_idr: parsed.data.amount_idr,
          payment_method: parsed.data.payment_method,
          description: parsed.data.description,
          status: parsed.data.status,
          ...(parsed.data.transaction_date
            ? { transaction_date: parsed.data.transaction_date }
            : {}),
        })
        .select('*')
        .single();

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ data }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.patch('/transactions/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const parsed = updateTransactionSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi update transaksi gagal', issues: parsed.error.issues }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('transactions')
        .update(parsed.data)
        .eq('id', id)
        .eq('tenant_id', tenant.id)
        .select('*')
        .maybeSingle();

      if (error) return c.json({ error: error.message }, 400);
      if (!data) return c.json({ error: 'Transaksi tidak ditemukan' }, 404);
      return c.json({ data });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Customer Orders
  // ---------------------------------------------------------------------------
  router.get('/orders', async (c) => {
    try {
      const tenant = await requireTenant();
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('tenant_id', tenant.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) return c.json({ error: error.message }, 500);
      return c.json({ data: data ?? [] });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.patch('/orders/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const parsed = updateOrderStatusSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Status order tidak valid', issues: parsed.error.issues }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('orders')
        .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('tenant_id', tenant.id)
        .select('*')
        .maybeSingle();

      if (error) return c.json({ error: error.message }, 400);
      if (!data) return c.json({ error: 'Order tidak ditemukan' }, 404);
      return c.json({ data });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Store Settings, Whitelist (`tenant_users`), & Human Handover Sessions
  // ---------------------------------------------------------------------------
  router.get('/settings', async (c) => {
    try {
      const tenant = await requireTenant();
      const supabase = getSupabaseAdmin();
      const { data: users, error } = await supabase
        .from('tenant_users')
        .select('*')
        .eq('tenant_id', tenant.id)
        .order('created_at', { ascending: true });

      if (error) return c.json({ error: error.message }, 500);
      return c.json({ tenant, whitelist: users ?? [] });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.patch('/settings', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = updateSettingsSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi pengaturan gagal', issues: parsed.error.issues }, 400);
      }

      const payload: Record<string, unknown> = {};
      if (parsed.data.business_name !== undefined) payload.business_name = parsed.data.business_name;
      if (parsed.data.bot_persona !== undefined) payload.bot_persona = parsed.data.bot_persona;
      if (parsed.data.qris_image_url !== undefined) {
        payload.qris_image_url = parsed.data.qris_image_url || null;
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('tenants')
        .update(payload)
        .eq('id', tenant.id)
        .select('*')
        .single();

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ tenant: data });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.post('/settings/whitelist', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = createWhitelistSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Validasi whitelist gagal', issues: parsed.error.issues }, 400);
      }

      let normalizedPhone: string;
      try {
        normalizedPhone = normalizeWhatsAppPhone(parsed.data.phone_number);
      } catch (phoneErr) {
        return c.json(
          { error: phoneErr instanceof Error ? phoneErr.message : 'Nomor WA tidak valid' },
          400,
        );
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('tenant_users')
        .insert({
          tenant_id: tenant.id,
          phone_number: normalizedPhone,
          full_name: parsed.data.full_name,
          role: parsed.data.role,
        })
        .select('*')
        .single();

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ data }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.delete('/settings/whitelist/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const supabase = getSupabaseAdmin();

      const { error } = await supabase
        .from('tenant_users')
        .delete()
        .eq('id', id)
        .eq('tenant_id', tenant.id);

      if (error) return c.json({ error: error.message }, 400);
      return c.json({ deleted: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.get('/handovers', async (c) => {
    try {
      const tenant = await requireTenant();
      const supabase = getSupabaseAdmin();

      const { data, error } = await supabase
        .from('chat_sessions')
        .select('*')
        .eq('tenant_id', tenant.id)
        .order('is_human_handover', { ascending: false })
        .order('last_message_at', { ascending: false })
        .limit(50);

      if (error) return c.json({ error: error.message }, 500);
      return c.json({ data: data ?? [] });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  router.patch('/handovers/:id', async (c) => {
    try {
      const tenant = await requireTenant();
      const id = c.req.param('id');
      const parsed = updateHandoverSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Payload handover tidak valid' }, 400);
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('chat_sessions')
        .update({
          is_human_handover: parsed.data.is_human_handover,
          ...(parsed.data.is_human_handover ? {} : { handover_reason: null }),
        })
        .eq('id', id)
        .eq('tenant_id', tenant.id)
        .select('*')
        .maybeSingle();

      if (error) return c.json({ error: error.message }, 400);
      if (!data) return c.json({ error: 'Sesi chat tidak ditemukan' }, 404);
      return c.json({ data });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Error' }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // 6. Live E2E Chat Simulator (runs real AgentOrchestrator + Tools + Supabase)
  // ---------------------------------------------------------------------------
  router.post('/simulator/chat', async (c) => {
    try {
      const tenant = await requireTenant();
      const parsed = simulatorChatSchema.safeParse(await c.req.json());
      if (!parsed.success) {
        return c.json({ error: 'Payload simulator tidak valid', issues: parsed.error.issues }, 400);
      }

      let senderPhone: string;
      try {
        senderPhone = normalizeWhatsAppPhone(parsed.data.sender_phone);
      } catch (phoneErr) {
        return c.json(
          { error: phoneErr instanceof Error ? phoneErr.message : 'Nomor WA tidak valid' },
          400,
        );
      }

      const capturedReplies: Array<{
        type: 'text' | 'image';
        toPhone: string;
        text?: string;
        imageUrl?: string;
        caption?: string;
      }> = [];

      const captureAdapter: WhatsAppAdapter = {
        provider: 'waha',
        parseWebhook: () => [],
        sendText: async (params) => {
          capturedReplies.push({ type: 'text', toPhone: params.toPhone, text: params.text });
        },
        sendImage: async (params) => {
          capturedReplies.push({
            type: 'image',
            toPhone: params.toPhone,
            imageUrl: params.imageUrl,
            caption: params.caption,
          });
        },
        downloadMedia: async () => ({
          buffer: Buffer.alloc(0),
          mimeType: 'image/jpeg',
          sizeBytes: 0,
        }),
      };

      const orchestrator = new AgentOrchestrator({
        resolveTenantById: async () => tenant,
        getAdapter: () => captureAdapter,
      });

      const outcome = await orchestrator.handleDebouncedBatch({
        tenantId: tenant.id,
        provider: 'waha',
        senderPhone,
        senderName: parsed.data.sender_name,
        combinedText: parsed.data.message,
        messages: [],
        mediaItems: [],
      });

      return c.json({
        status: outcome.status,
        mode: outcome.mode ?? null,
        sender_phone: senderPhone,
        replies: capturedReplies,
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal menjalankan simulator AI' },
        500,
      );
    }
  });

  return router;
}
