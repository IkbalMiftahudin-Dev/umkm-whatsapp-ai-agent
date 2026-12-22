import type {
  ChatMessage,
  ChatSession,
  Order,
  OrderItem,
  Product,
  Tenant,
  TenantUser,
  Transaction,
} from '@umkm/shared';
import { describe, expect, it } from 'vitest';
import type { ChatMemoryStore } from '../../services/chat-memory.js';
import type { UmkmDomainRepository } from '../../services/umkm-repository.js';
import type { WhatsAppAdapter } from '../../whatsapp/types.js';
import { createUmkmToolsForContext } from './index.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const PROD_KOPI_ID = '33333333-3333-4333-8333-333333333301';
const PROD_AMERICANO_ID = '33333333-3333-4333-8333-333333333302';

const MOCK_TENANT: Tenant = {
  id: TENANT_ID,
  business_name: 'Warung Kopi Santai',
  wa_phone_number_id: 'waha-default-session',
  wa_display_number: '628111000222',
  qris_image_url: 'https://example.com/qris.png',
  bot_persona: 'Ramah dan sopan',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

function createInMemoryUmkmRepo() {
  const products: Product[] = [
    {
      id: PROD_KOPI_ID,
      tenant_id: TENANT_ID,
      sku: 'KSA-001',
      name: 'Kopi Susu Gula Aren',
      category: 'Kopi',
      price_idr: 18000,
      stock: 5,
      description: 'Kopi susu gula aren',
      is_active: true,
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      id: PROD_AMERICANO_ID,
      tenant_id: TENANT_ID,
      sku: 'AMD-002',
      name: 'Americano Dingin',
      category: 'Kopi',
      price_idr: 15000,
      stock: 2,
      description: 'Double shot espresso',
      is_active: true,
      updated_at: '2026-01-01T00:00:00Z',
    },
  ];

  const owners: TenantUser[] = [
    {
      id: '22222222-2222-4222-8222-222222222222',
      tenant_id: TENANT_ID,
      phone_number: '6281234567890',
      full_name: 'Budi Santoso',
      role: 'owner',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const orders: Order[] = [];
  const transactions: Transaction[] = [];

  const repo: UmkmDomainRepository = {
    searchProducts: async (tenantId, keyword, onlyInStock) => {
      const q = keyword.toLowerCase();
      return products.filter(
        (p) =>
          p.tenant_id === tenantId &&
          p.is_active &&
          (!onlyInStock || p.stock > 0) &&
          (p.name.toLowerCase().includes(q) ||
            (p.category?.toLowerCase().includes(q) ?? false) ||
            (p.sku?.toLowerCase().includes(q) ?? false)),
      );
    },
    getProductsByIds: async (tenantId, ids) =>
      products.filter((p) => p.tenant_id === tenantId && p.is_active && ids.includes(p.id)),
    decrementStockAtomic: async (tenantId, productId, quantity) => {
      const prod = products.find((p) => p.tenant_id === tenantId && p.id === productId && p.is_active);
      if (!prod || prod.stock < quantity) {
        throw new Error(`Stok tidak mencukupi untuk produk ${productId}`);
      }
      prod.stock -= quantity;
      return { id: prod.id, name: prod.name, remainingStock: prod.stock };
    },
    incrementStock: async (tenantId, productId, quantity) => {
      const prod = products.find((p) => p.tenant_id === tenantId && p.id === productId);
      if (!prod) throw new Error('Produk tidak ditemukan');
      prod.stock += quantity;
      return prod;
    },
    setStock: async (tenantId, productId, quantity) => {
      const prod = products.find((p) => p.tenant_id === tenantId && p.id === productId);
      if (!prod) throw new Error('Produk tidak ditemukan');
      prod.stock = quantity;
      return prod;
    },
    createOrderWithItems: async (params) => {
      const order: Order = {
        id: `44444444-4444-4444-8444-44444444440${orders.length + 1}`,
        tenant_id: params.tenantId,
        order_code: params.orderCode,
        customer_phone: params.customerPhone,
        customer_name: params.customerName ?? null,
        total_amount_idr: params.totalAmountIdr,
        status: 'pending_payment',
        payment_proof_url: null,
        notes: params.notes ?? null,
        created_at: '2026-12-21T01:00:00Z',
        updated_at: '2026-12-21T01:00:00Z',
      };
      orders.push(order);
      const items: OrderItem[] = params.items.map((i, idx) => ({
        id: `item-${idx + 1}`,
        tenant_id: params.tenantId,
        order_id: order.id,
        product_id: i.productId,
        product_name_snapshot: i.productNameSnapshot,
        unit_price_idr: i.unitPriceIdr,
        quantity: i.quantity,
        subtotal_idr: i.subtotalIdr,
      }));
      return { order, items };
    },
    listOwnerUsers: async (tenantId) => owners.filter((o) => o.tenant_id === tenantId),
    createDraftTransaction: async (params) => {
      const trx: Transaction = {
        id: `55555555-5555-4555-8555-55555555550${transactions.length + 1}`,
        tenant_id: params.tenantId,
        order_id: null,
        type: params.type,
        category: params.category,
        amount_idr: params.amountIdr,
        payment_method: params.paymentMethod,
        description: params.description,
        receipt_url: params.receiptUrl ?? null,
        status: 'draft',
        recorded_by_phone: params.recordedByPhone,
        transaction_date: params.transactionDate,
        created_at: '2026-12-21T01:00:00Z',
      };
      transactions.push(trx);
      return trx;
    },
    resolveDraftTransaction: async (tenantId, transactionId, nextStatus) => {
      const trx = transactions.find(
        (t) => t.tenant_id === tenantId && t.id === transactionId && t.status === 'draft',
      );
      if (!trx) return null;
      trx.status = nextStatus;
      return trx;
    },
    listConfirmedTransactions: async (tenantId, startDate, endDate) =>
      transactions.filter(
        (t) =>
          t.tenant_id === tenantId &&
          t.status === 'confirmed' &&
          t.transaction_date >= startDate &&
          t.transaction_date <= endDate,
      ),
  };

  return { repo, products, orders, transactions };
}

function createMockMemoryAndAdapter() {
  let handoverEnabled = false;
  let handoverReason: string | null = null;
  const sentImages: Array<{ toPhone: string; imageUrl: string }> = [];
  const sentTexts: Array<{ toPhone: string; text: string }> = [];

  const memoryStore: ChatMemoryStore = {
    getOrCreateSession: async () =>
      ({
        id: 'session-1',
        tenant_id: TENANT_ID,
        contact_phone: '6289999999999',
        is_human_handover: handoverEnabled,
        handover_reason: handoverReason,
        last_message_at: '2026-12-21T01:00:00Z',
      }) satisfies ChatSession,
    setHumanHandover: async (_t, _s, enabled, reason) => {
      handoverEnabled = enabled;
      handoverReason = reason ?? null;
    },
    getRecentMessages: async () => [] as ChatMessage[],
    appendMessage: async () => ({}) as ChatMessage,
  };

  const adapter: WhatsAppAdapter = {
    provider: 'waha',
    parseWebhook: () => [],
    sendText: async (p) => {
      sentTexts.push({ toPhone: p.toPhone, text: p.text });
    },
    sendImage: async (p) => {
      sentImages.push({ toPhone: p.toPhone, imageUrl: p.imageUrl });
    },
    downloadMedia: async () => ({ buffer: Buffer.alloc(0), mimeType: 'image/jpeg', sizeBytes: 0 }),
  };

  return {
    memoryStore,
    adapter,
    getHandoverState: () => ({ handoverEnabled, handoverReason }),
    sentImages,
    sentTexts,
  };
}

describe('UMKM Tool Factory — Security & Role Separation', () => {
  it('exposes strictly Customer tools to customer mode and Owner tools to owner mode without tenant_id parameter', () => {
    const { repo } = createInMemoryUmkmRepo();
    const { memoryStore, adapter } = createMockMemoryAndAdapter();

    const customerTools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'customer', sessionId: 's1', senderPhone: '6289999999999', adapter },
      { repo, memoryStore },
    );
    const ownerTools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'owner', sessionId: 's2', senderPhone: '6281234567890', adapter },
      { repo, memoryStore },
    );

    expect(Object.keys(customerTools).sort()).toEqual([
      'create_order_draft',
      'escalate_to_human',
      'search_products',
    ]);
    expect(Object.keys(ownerTools).sort()).toEqual([
      'draft_cash_transaction',
      'get_financial_summary',
      'resolve_draft_transaction',
      'update_product_stock',
    ]);

    // Verify no tool schema accepts `tenant_id`
    for (const t of [...Object.values(customerTools), ...Object.values(ownerTools)]) {
      const shape = (t.inputSchema as { shape?: Record<string, unknown> }).shape ?? {};
      expect(shape).not.toHaveProperty('tenant_id');
    }
  });
});

describe('Customer Agent Tools', () => {
  it('computes server-side pricing, decrements stock atomically, and sends QRIS', async () => {
    const { repo, products } = createInMemoryUmkmRepo();
    const { memoryStore, adapter, sentImages } = createMockMemoryAndAdapter();

    const tools = createUmkmToolsForContext(
      {
        tenant: MOCK_TENANT,
        mode: 'customer',
        sessionId: 's1',
        senderPhone: '6289999999999',
        senderName: 'Andi',
        adapter,
      },
      { repo, memoryStore },
    );

    const res = (await tools.create_order_draft!.execute!(
      {
        items: [
          { product_id: PROD_KOPI_ID, quantity: 2 },
          { product_id: PROD_AMERICANO_ID, quantity: 1 },
        ],
      },
      { toolCallId: 'tc1', messages: [], context: undefined },
    )) as { success: boolean; total_amount_idr: number; qris_sent: boolean };

    expect(res.success).toBe(true);
    // 2 * 18000 + 1 * 15000 = 51000 (computed strictly from DB)
    expect(res.total_amount_idr).toBe(51000);
    expect(res.qris_sent).toBe(true);
    expect(sentImages).toHaveLength(1);
    expect(products[0]?.stock).toBe(3); // 5 - 2
    expect(products[1]?.stock).toBe(1); // 2 - 1
  });

  it('rolls back decremented stock when a subsequent item has insufficient stock', async () => {
    const { repo, products } = createInMemoryUmkmRepo();
    const { memoryStore, adapter } = createMockMemoryAndAdapter();

    const tools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'customer', sessionId: 's1', senderPhone: '6289999999999', adapter },
      { repo, memoryStore },
    );

    const res = (await tools.create_order_draft!.execute!(
      {
        items: [
          { product_id: PROD_KOPI_ID, quantity: 2 }, // succeeds (5 -> 3)
          { product_id: PROD_AMERICANO_ID, quantity: 99 }, // fails (only 2 in stock)
        ],
      },
      { toolCallId: 'tc2', messages: [], context: undefined },
    )) as { success: boolean; error: string };

    expect(res.success).toBe(false);
    expect(res.error).toBe('INSUFFICIENT_STOCK');
    // Stock must be rolled back to original values
    expect(products[0]?.stock).toBe(5);
    expect(products[1]?.stock).toBe(2);
  });

  it('activates human handover flag and notifies owner', async () => {
    const { repo } = createInMemoryUmkmRepo();
    const { memoryStore, adapter, getHandoverState, sentTexts } = createMockMemoryAndAdapter();

    const tools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'customer', sessionId: 's1', senderPhone: '6289999999999', adapter },
      { repo, memoryStore },
    );

    const res = (await tools.escalate_to_human!.execute!(
      { reason: 'Pelanggan komplain kopi tumpah', urgency: 'high' },
      { toolCallId: 'tc3', messages: [], context: undefined },
    )) as { success: boolean; is_human_handover: boolean; owners_notified: number };

    expect(res.success).toBe(true);
    expect(res.is_human_handover).toBe(true);
    expect(res.owners_notified).toBe(1);
    expect(getHandoverState().handoverEnabled).toBe(true);
    expect(sentTexts[0]?.toPhone).toBe('6281234567890');
  });
});

describe('Owner Agent Tools', () => {
  it('enforces draft-to-confirmed bookkeeping and excludes unconfirmed drafts from financial summary', async () => {
    const { repo } = createInMemoryUmkmRepo();
    const { memoryStore, adapter } = createMockMemoryAndAdapter();

    const tools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'owner', sessionId: 's2', senderPhone: '6281234567890', adapter },
      { repo, memoryStore, now: () => new Date('2026-12-21T02:00:00Z') },
    );

    // 1. Create IN draft (150,000) & OUT draft (40,000)
    const inDraft = (await tools.draft_cash_transaction!.execute!(
      {
        type: 'IN',
        amount_idr: 150000,
        category: 'Penjualan',
        payment_method: 'QRIS',
        description: 'Penjualan shift pagi',
      },
      { toolCallId: 'tc4', messages: [], context: undefined },
    )) as { transaction_id: string; status: string };

    const outDraft = (await tools.draft_cash_transaction!.execute!(
      {
        type: 'OUT',
        amount_idr: 40000,
        category: 'Bahan Baku',
        payment_method: 'TUNAI',
        description: 'Beli susu segar',
      },
      { toolCallId: 'tc5', messages: [], context: undefined },
    )) as { transaction_id: string; status: string };

    expect(inDraft.status).toBe('draft');
    expect(outDraft.status).toBe('draft');

    // Before confirmation: summary must show 0
    const beforeSummary = (await tools.get_financial_summary!.execute!(
      { start_date: '2026-12-21', end_date: '2026-12-21' },
      { toolCallId: 'tc6', messages: [], context: undefined },
    )) as { transaction_count: number; net_profit_idr: number };

    expect(beforeSummary.transaction_count).toBe(0);
    expect(beforeSummary.net_profit_idr).toBe(0);

    // Confirm both drafts
    await tools.resolve_draft_transaction!.execute!(
      { transaction_id: inDraft.transaction_id, action: 'confirm' },
      { toolCallId: 'tc7', messages: [], context: undefined },
    );
    await tools.resolve_draft_transaction!.execute!(
      { transaction_id: outDraft.transaction_id, action: 'confirm' },
      { toolCallId: 'tc8', messages: [], context: undefined },
    );

    // After confirmation: summary reflects 150,000 IN - 40,000 OUT = 110,000 net profit
    const afterSummary = (await tools.get_financial_summary!.execute!(
      { start_date: '2026-12-21', end_date: '2026-12-21' },
      { toolCallId: 'tc9', messages: [], context: undefined },
    )) as {
      transaction_count: number;
      total_in_idr: number;
      total_out_idr: number;
      net_profit_idr: number;
    };

    expect(afterSummary.transaction_count).toBe(2);
    expect(afterSummary.total_in_idr).toBe(150000);
    expect(afterSummary.total_out_idr).toBe(40000);
    expect(afterSummary.net_profit_idr).toBe(110000);
  });

  it('updates product stock safely and prevents negative stock on subtract', async () => {
    const { repo, products } = createInMemoryUmkmRepo();
    const { memoryStore, adapter } = createMockMemoryAndAdapter();

    const tools = createUmkmToolsForContext(
      { tenant: MOCK_TENANT, mode: 'owner', sessionId: 's2', senderPhone: '6281234567890', adapter },
      { repo, memoryStore },
    );

    const addRes = (await tools.update_product_stock!.execute!(
      { product_keyword: 'Americano', operation: 'add', quantity: 10 },
      { toolCallId: 'tc10', messages: [], context: undefined },
    )) as { success: boolean; remaining_stock: number };

    expect(addRes.success).toBe(true);
    expect(addRes.remaining_stock).toBe(12);

    const failSubtract = (await tools.update_product_stock!.execute!(
      { product_keyword: 'Americano', operation: 'subtract', quantity: 99 },
      { toolCallId: 'tc11', messages: [], context: undefined },
    )) as { success: boolean; error: string };

    expect(failSubtract.success).toBe(false);
    expect(failSubtract.error).toBe('INSUFFICIENT_STOCK');
    expect(products[1]?.stock).toBe(12);
  });
});
