import { randomBytes } from 'node:crypto';
import { formatRupiah } from '@umkm/shared';
import { tool } from 'ai';
import { z } from 'zod';
import type { ChatMemoryStore } from '../../services/chat-memory.js';
import type { UmkmDomainRepository } from '../../services/umkm-repository.js';
import type { WhatsAppAdapter } from '../../whatsapp/types.js';
import type { ToolRegistryContext } from '../orchestrator.js';
import { formatCurrentWibContext } from '../prompts.js';

export interface CustomerToolDependencies {
  repo: UmkmDomainRepository;
  memoryStore: ChatMemoryStore;
  adapter?: WhatsAppAdapter;
  now?: () => Date;
}

function generateOrderCode(now: Date): string {
  const { isoDate } = formatCurrentWibContext(now);
  const compactDate = isoDate.replace(/-/g, '');
  const suffix = randomBytes(2).toString('hex').toUpperCase();
  return `ORD-${compactDate}-${suffix}`;
}

/**
 * Customer Agent tools — `tenant_id` is strictly bound via closure (`ctx.tenant.id`)
 * and NEVER exposed in any Zod parameter schema.
 */
export function createCustomerTools(ctx: ToolRegistryContext, deps: CustomerToolDependencies) {
  const tenantId = ctx.tenant.id;
  const nowFn = deps.now ?? (() => new Date());

  const search_products = tool({
    description:
      'Cari produk di katalog toko untuk mengecek harga resmi, varian, dan stok real-time.',
    inputSchema: z.object({
      keyword: z.string().min(1).describe('Kata kunci nama produk, kategori, atau SKU.'),
      only_in_stock: z.boolean().default(true).describe('Jika true, hanya tampilkan stok > 0.'),
    }),
    execute: async ({ keyword, only_in_stock }) => {
      const products = await deps.repo.searchProducts(tenantId, keyword, only_in_stock);

      if (products.length === 0) {
        return {
          found: false,
          count: 0,
          products: [],
          message: `Produk dengan kata kunci "${keyword}" tidak ditemukan atau sedang habis.`,
        };
      }

      return {
        found: true,
        count: products.length,
        products: products.map((p) => ({
          product_id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          price_idr: p.price_idr,
          formatted_price: formatRupiah(p.price_idr),
          stock: p.stock,
          description: p.description,
        })),
      };
    },
  });

  const create_order_draft = tool({
    description:
      'Membuat pesanan pelanggan. Hanya kirim product_id dan quantity — harga resmi dan total belanja selalu dihitung di server dan stok dikurangi secara atomik.',
    inputSchema: z.object({
      customer_name: z.string().optional().describe('Nama pelanggan jika disebutkan.'),
      items: z
        .array(
          z.object({
            product_id: z.string().uuid().describe('UUID produk resmi dari hasil search_products.'),
            quantity: z.number().int().min(1).describe('Jumlah pesanan minimal 1.'),
          }),
        )
        .min(1),
      notes: z.string().optional().describe('Catatan tambahan pesanan.'),
    }),
    execute: async ({ customer_name, items, notes }) => {
      // Merge duplicate product_ids so atomic stock checks evaluate total requested qty
      const qtyByProductId = new Map<string, number>();
      for (const item of items) {
        qtyByProductId.set(item.product_id, (qtyByProductId.get(item.product_id) ?? 0) + item.quantity);
      }

      const productIds = Array.from(qtyByProductId.keys());
      const products = await deps.repo.getProductsByIds(tenantId, productIds);
      const productMap = new Map(products.map((p) => [p.id, p]));

      for (const pid of productIds) {
        if (!productMap.has(pid)) {
          return {
            success: false,
            error: 'PRODUCT_NOT_FOUND',
            message: `Produk dengan ID ${pid} tidak ditemukan atau sudah tidak aktif.`,
          };
        }
      }

      // Atomically decrement stock item by item; compensate on failure
      const decremented: Array<{ productId: string; quantity: number }> = [];
      try {
        for (const [productId, quantity] of qtyByProductId.entries()) {
          await deps.repo.decrementStockAtomic(tenantId, productId, quantity);
          decremented.push({ productId, quantity });
        }
      } catch (err) {
        for (const rollback of decremented) {
          await deps.repo.incrementStock(tenantId, rollback.productId, rollback.quantity).catch(() => {});
        }
        return {
          success: false,
          error: 'INSUFFICIENT_STOCK',
          message: err instanceof Error ? err.message : 'Stok tidak mencukupi untuk pesanan ini.',
        };
      }

      // Compute official server-side pricing using integer BIGINT values
      let totalAmountIdr = 0;
      const computedItems = Array.from(qtyByProductId.entries()).map(([productId, quantity]) => {
        const product = productMap.get(productId)!;
        const unitPriceIdr = product.price_idr;
        const subtotalIdr = unitPriceIdr * quantity;
        totalAmountIdr += subtotalIdr;
        return {
          productId,
          productNameSnapshot: product.name,
          unitPriceIdr,
          quantity,
          subtotalIdr,
        };
      });

      const orderCode = generateOrderCode(nowFn());

      try {
        const { order } = await deps.repo.createOrderWithItems({
          tenantId,
          orderCode,
          customerPhone: ctx.senderPhone,
          customerName: customer_name ?? ctx.senderName ?? null,
          totalAmountIdr,
          notes: notes ?? null,
          items: computedItems,
        });

        let qrisSent = false;
        if (ctx.tenant.qris_image_url && deps.adapter) {
          try {
            await deps.adapter.sendImage({
              toPhone: ctx.senderPhone,
              imageUrl: ctx.tenant.qris_image_url,
              caption: `QRIS Pembayaran ${ctx.tenant.business_name} — Kode Order: ${order.order_code} (${formatRupiah(totalAmountIdr)})`,
              fromPhoneNumberId: ctx.tenant.wa_phone_number_id,
            });
            qrisSent = true;
          } catch (imgErr) {
            console.warn('[CustomerTools] Gagal mengirim gambar QRIS:', imgErr);
          }
        }

        return {
          success: true,
          order_id: order.id,
          order_code: order.order_code,
          status: order.status,
          total_amount_idr: totalAmountIdr,
          formatted_total: formatRupiah(totalAmountIdr),
          qris_sent: qrisSent,
          items: computedItems.map((i) => ({
            product_name: i.productNameSnapshot,
            quantity: i.quantity,
            unit_price_idr: i.unitPriceIdr,
            formatted_unit_price: formatRupiah(i.unitPriceIdr),
            subtotal_idr: i.subtotalIdr,
            formatted_subtotal: formatRupiah(i.subtotalIdr),
          })),
        };
      } catch (err) {
        // Rollback stock if order insertion fails
        for (const rollback of decremented) {
          await deps.repo.incrementStock(tenantId, rollback.productId, rollback.quantity).catch(() => {});
        }
        throw err;
      }
    },
  });

  const escalate_to_human = tool({
    description:
      'Hentikan balasan AI otomatis dan panggil admin/pemilik toko jika ada komplain, refund, nego ekstrem, atau pertanyaan di luar katalog.',
    inputSchema: z.object({
      reason: z.string().min(3).describe('Ringkasan alasan eskalasi ke admin manusia.'),
      urgency: z.enum(['low', 'medium', 'high']).describe('Tingkat urgensi eskalasi.'),
    }),
    execute: async ({ reason, urgency }) => {
      await deps.memoryStore.setHumanHandover(tenantId, ctx.sessionId, true, `[${urgency.toUpperCase()}] ${reason}`);

      // Best-effort alert to whitelisted owners/staff
      let ownersNotified = 0;
      if (deps.adapter) {
        try {
          const owners = await deps.repo.listOwnerUsers(tenantId);
          for (const owner of owners) {
            await deps.adapter
              .sendText({
                toPhone: owner.phone_number,
                text: `🔔 [Human Handover - ${urgency.toUpperCase()}]\nPelanggan: ${ctx.senderName ?? '-'} (${ctx.senderPhone})\nAlasan: ${reason}\nBot otomatis dinonaktifkan untuk chat ini.`,
                fromPhoneNumberId: ctx.tenant.wa_phone_number_id,
              })
              .then(() => {
                ownersNotified += 1;
              })
              .catch(() => {});
          }
        } catch {
          // Ignore notification failure; handover flag is already persisted
        }
      }

      return {
        success: true,
        is_human_handover: true,
        urgency,
        owners_notified: ownersNotified,
        message: 'Percakapan telah dialihkan ke admin toko. Balasan otomatis AI dinonaktifkan.',
      };
    },
  });

  return {
    search_products,
    create_order_draft,
    escalate_to_human,
  };
}
