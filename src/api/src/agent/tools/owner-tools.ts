import { formatRupiah } from '@umkm/shared';
import { tool } from 'ai';
import { z } from 'zod';
import type { UmkmDomainRepository } from '../../services/umkm-repository.js';
import type { ToolRegistryContext } from '../orchestrator.js';
import { formatCurrentWibContext } from '../prompts.js';

export interface OwnerToolDependencies {
  repo: UmkmDomainRepository;
  now?: () => Date;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Owner/Staff Agent tools — `tenant_id` is strictly bound via closure (`ctx.tenant.id`)
 * and NEVER exposed in any Zod parameter schema.
 */
export function createOwnerTools(ctx: ToolRegistryContext, deps: OwnerToolDependencies) {
  const tenantId = ctx.tenant.id;
  const nowFn = deps.now ?? (() => new Date());

  const draft_cash_transaction = tool({
    description:
      'Mencatat draft pemasukan (IN) atau pengeluaran (OUT) kas dari teks, voice note, atau foto struk. Selalu masuk status draft sampai pemilik mengonfirmasi.',
    inputSchema: z.object({
      type: z.enum(['IN', 'OUT']).describe('IN untuk pemasukan kas, OUT untuk pengeluaran kas.'),
      amount_idr: z
        .number()
        .int()
        .min(1)
        .describe('Nominal Rupiah bilangan bulat positif tanpa titik/desimal (contoh: 50000).'),
      category: z.enum([
        'Penjualan',
        'Bahan Baku',
        'Operasional',
        'Gaji',
        'Pemasaran',
        'Lainnya',
      ]),
      payment_method: z.enum(['TUNAI', 'QRIS', 'TRANSFER']).default('TUNAI'),
      description: z.string().min(2).describe('Keterangan singkat transaksi.'),
      transaction_date: z
        .string()
        .regex(ISO_DATE_REGEX, 'Format tanggal wajib YYYY-MM-DD')
        .optional()
        .describe('Tanggal transaksi (YYYY-MM-DD), default hari ini WIB.'),
    }),
    execute: async ({ type, amount_idr, category, payment_method, description, transaction_date }) => {
      const effectiveDate = transaction_date ?? formatCurrentWibContext(nowFn()).isoDate;

      const trx = await deps.repo.createDraftTransaction({
        tenantId,
        type,
        amountIdr: amount_idr,
        category,
        paymentMethod: payment_method,
        description: description.trim(),
        recordedByPhone: ctx.senderPhone,
        transactionDate: effectiveDate,
      });

      return {
        success: true,
        transaction_id: trx.id,
        status: trx.status, // Always 'draft'
        type: trx.type,
        amount_idr: trx.amount_idr,
        formatted_amount: formatRupiah(trx.amount_idr),
        category: trx.category,
        payment_method: trx.payment_method,
        description: trx.description,
        transaction_date: trx.transaction_date,
        requires_confirmation: true,
        instruction:
          'Tampilkan ringkasan draft ini ke pemilik toko dan minta konfirmasi eksplisit (YA untuk konfirmasi, BATAL untuk void).',
      };
    },
  });

  const resolve_draft_transaction = tool({
    description:
      'Menyetujui (confirm) atau membatalkan (void) draft transaksi kas setelah pemilik memberikan konfirmasi eksplisit.',
    inputSchema: z.object({
      transaction_id: z.string().uuid().describe('UUID transaksi draft yang akan diproses.'),
      action: z.enum(['confirm', 'void']).describe('confirm untuk simpan permanen, void untuk batalkan.'),
    }),
    execute: async ({ transaction_id, action }) => {
      const nextStatus = action === 'confirm' ? 'confirmed' : 'void';
      const updated = await deps.repo.resolveDraftTransaction(tenantId, transaction_id, nextStatus);

      if (!updated) {
        return {
          success: false,
          error: 'DRAFT_NOT_FOUND',
          message: 'Transaksi draft tidak ditemukan atau sudah pernah dikonfirmasi/dibatalkan.',
        };
      }

      return {
        success: true,
        transaction_id: updated.id,
        status: updated.status,
        type: updated.type,
        formatted_amount: formatRupiah(updated.amount_idr),
        description: updated.description,
      };
    },
  });

  const update_product_stock = tool({
    description: 'Menambah, mengurangi, atau mengatur ulang jumlah stok produk di katalog toko.',
    inputSchema: z.object({
      product_keyword: z.string().min(1).describe('Nama atau SKU produk yang ingin diubah stoknya.'),
      operation: z.enum(['add', 'subtract', 'set']),
      quantity: z.number().int().min(0).describe('Jumlah stok (>= 0).'),
    }),
    execute: async ({ product_keyword, operation, quantity }) => {
      const matches = await deps.repo.searchProducts(tenantId, product_keyword, false);

      if (matches.length === 0) {
        return {
          success: false,
          error: 'PRODUCT_NOT_FOUND',
          message: `Produk dengan kata kunci "${product_keyword}" tidak ditemukan.`,
        };
      }

      // If multiple products match, prefer exact name/SKU match; otherwise ask owner to clarify
      let target = matches[0]!;
      if (matches.length > 1) {
        const lower = product_keyword.trim().toLowerCase();
        const exact = matches.find(
          (p) => p.name.toLowerCase() === lower || (p.sku && p.sku.toLowerCase() === lower),
        );
        if (!exact) {
          return {
            success: false,
            error: 'AMBIGUOUS_PRODUCT',
            message: 'Ditemukan beberapa produk yang cocok. Minta pemilik menyebutkan nama lebih spesifik.',
            candidates: matches.map((p) => ({
              product_id: p.id,
              name: p.name,
              sku: p.sku,
              current_stock: p.stock,
            })),
          };
        }
        target = exact;
      }

      if (operation === 'subtract') {
        if (quantity === 0) {
          return {
            success: true,
            product_id: target.id,
            product_name: target.name,
            remaining_stock: target.stock,
          };
        }
        try {
          const result = await deps.repo.decrementStockAtomic(tenantId, target.id, quantity);
          return {
            success: true,
            product_id: result.id,
            product_name: result.name,
            operation,
            quantity,
            remaining_stock: result.remainingStock,
          };
        } catch (err) {
          return {
            success: false,
            error: 'INSUFFICIENT_STOCK',
            message: err instanceof Error ? err.message : 'Stok tidak mencukupi untuk dikurangi.',
          };
        }
      }

      const updated =
        operation === 'add'
          ? await deps.repo.incrementStock(tenantId, target.id, quantity)
          : await deps.repo.setStock(tenantId, target.id, quantity);

      return {
        success: true,
        product_id: updated.id,
        product_name: updated.name,
        operation,
        quantity,
        remaining_stock: updated.stock,
      };
    },
  });

  const get_financial_summary = tool({
    description:
      'Mengambil ringkasan total pemasukan, pengeluaran, dan laba bersih HANYA dari transaksi berstatus confirmed dalam rentang tanggal tertentu.',
    inputSchema: z.object({
      start_date: z.string().regex(ISO_DATE_REGEX, 'Format tanggal wajib YYYY-MM-DD'),
      end_date: z.string().regex(ISO_DATE_REGEX, 'Format tanggal wajib YYYY-MM-DD'),
    }),
    execute: async ({ start_date, end_date }) => {
      if (start_date > end_date) {
        return {
          success: false,
          error: 'INVALID_DATE_RANGE',
          message: 'start_date tidak boleh lebih besar dari end_date.',
        };
      }

      const transactions = await deps.repo.listConfirmedTransactions(tenantId, start_date, end_date);

      let totalIn = 0n;
      let totalOut = 0n;
      const byCategory = new Map<string, { type: 'IN' | 'OUT'; total: bigint; count: number }>();

      for (const trx of transactions) {
        const amount = BigInt(trx.amount_idr);
        if (trx.type === 'IN') {
          totalIn += amount;
        } else {
          totalOut += amount;
        }

        const key = `${trx.type}:${trx.category}`;
        const existing = byCategory.get(key);
        if (existing) {
          existing.total += amount;
          existing.count += 1;
        } else {
          byCategory.set(key, { type: trx.type, total: amount, count: 1 });
        }
      }

      const netProfit = totalIn - totalOut;

      return {
        success: true,
        period: { start_date, end_date },
        transaction_count: transactions.length,
        total_in_idr: Number(totalIn),
        formatted_total_in: formatRupiah(totalIn),
        total_out_idr: Number(totalOut),
        formatted_total_out: formatRupiah(totalOut),
        net_profit_idr: Number(netProfit),
        formatted_net_profit: formatRupiah(netProfit),
        breakdown: Array.from(byCategory.entries()).map(([key, val]) => ({
          type: val.type,
          category: key.slice(key.indexOf(':') + 1),
          count: val.count,
          total_idr: Number(val.total),
          formatted_total: formatRupiah(val.total),
        })),
      };
    },
  });

  return {
    draft_cash_transaction,
    resolve_draft_transaction,
    update_product_stock,
    get_financial_summary,
  };
}
