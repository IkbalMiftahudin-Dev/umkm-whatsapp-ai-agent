import type {
  Order,
  OrderItem,
  Product,
  TenantUser,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '@umkm/shared';
import { getSupabaseAdmin } from '../lib/supabase.js';

export interface CreateOrderRecordParams {
  tenantId: string;
  orderCode: string;
  customerPhone: string;
  customerName?: string | null;
  totalAmountIdr: number;
  notes?: string | null;
  items: Array<{
    productId: string;
    productNameSnapshot: string;
    unitPriceIdr: number;
    quantity: number;
    subtotalIdr: number;
  }>;
}

export interface CreateDraftTransactionParams {
  tenantId: string;
  type: TransactionType;
  amountIdr: number;
  category: string;
  paymentMethod: string;
  description: string;
  recordedByPhone: string;
  transactionDate: string;
  receiptUrl?: string | null;
}

export interface UmkmDomainRepository {
  searchProducts(tenantId: string, keyword: string, onlyInStock: boolean): Promise<Product[]>;
  getProductsByIds(tenantId: string, productIds: string[]): Promise<Product[]>;
  decrementStockAtomic(
    tenantId: string,
    productId: string,
    quantity: number,
  ): Promise<{ id: string; name: string; remainingStock: number }>;
  incrementStock(tenantId: string, productId: string, quantity: number): Promise<Product>;
  setStock(tenantId: string, productId: string, quantity: number): Promise<Product>;
  createOrderWithItems(params: CreateOrderRecordParams): Promise<{ order: Order; items: OrderItem[] }>;
  listOwnerUsers(tenantId: string): Promise<TenantUser[]>;
  createDraftTransaction(params: CreateDraftTransactionParams): Promise<Transaction>;
  resolveDraftTransaction(
    tenantId: string,
    transactionId: string,
    nextStatus: Extract<TransactionStatus, 'confirmed' | 'void'>,
  ): Promise<Transaction | null>;
  listConfirmedTransactions(
    tenantId: string,
    startDate: string,
    endDate: string,
  ): Promise<Transaction[]>;
}

export class SupabaseUmkmRepository implements UmkmDomainRepository {
  public async searchProducts(
    tenantId: string,
    keyword: string,
    onlyInStock: boolean,
  ): Promise<Product[]> {
    const supabase = getSupabaseAdmin();
    const cleaned = keyword.trim().replace(/[%_,]/g, '');

    let query = supabase
      .from('products')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .limit(20);

    if (onlyInStock) {
      query = query.gt('stock', 0);
    }

    if (cleaned.length > 0) {
      query = query.or(`name.ilike.%${cleaned}%,category.ilike.%${cleaned}%,sku.ilike.%${cleaned}%`);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Gagal mencari produk: ${error.message}`);
    }
    return (data ?? []) as Product[];
  }

  public async getProductsByIds(tenantId: string, productIds: string[]): Promise<Product[]> {
    if (productIds.length === 0) return [];
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .in('id', productIds);

    if (error) {
      throw new Error(`Gagal mengambil produk by IDs: ${error.message}`);
    }
    return (data ?? []) as Product[];
  }

  public async decrementStockAtomic(
    tenantId: string,
    productId: string,
    quantity: number,
  ): Promise<{ id: string; name: string; remainingStock: number }> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase.rpc('decrement_product_stock', {
      p_tenant_id: tenantId,
      p_product_id: productId,
      p_quantity: quantity,
    });

    if (error) {
      throw new Error(error.message);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      throw new Error('Stok tidak mencukupi atau produk tidak ditemukan.');
    }

    return {
      id: String(row.id),
      name: String(row.name),
      remainingStock: Number(row.remaining_stock),
    };
  }

  public async incrementStock(
    tenantId: string,
    productId: string,
    quantity: number,
  ): Promise<Product> {
    const supabase = getSupabaseAdmin();

    const { data: current, error: fetchErr } = await supabase
      .from('products')
      .select('stock')
      .eq('id', productId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !current) {
      throw new Error(`Produk tidak ditemukan: ${fetchErr?.message ?? 'not found'}`);
    }

    const nextStock = Number(current.stock) + quantity;
    return this.setStock(tenantId, productId, nextStock);
  }

  public async setStock(tenantId: string, productId: string, quantity: number): Promise<Product> {
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new Error('Jumlah stok harus bilangan bulat >= 0.');
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('products')
      .update({ stock: quantity, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .eq('tenant_id', tenantId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal memperbarui stok produk: ${error?.message ?? 'not found'}`);
    }

    return data as Product;
  }

  public async createOrderWithItems(
    params: CreateOrderRecordParams,
  ): Promise<{ order: Order; items: OrderItem[] }> {
    const supabase = getSupabaseAdmin();

    const { data: orderData, error: orderErr } = await supabase
      .from('orders')
      .insert({
        tenant_id: params.tenantId,
        order_code: params.orderCode,
        customer_phone: params.customerPhone,
        customer_name: params.customerName ?? null,
        total_amount_idr: params.totalAmountIdr,
        status: 'pending_payment',
        notes: params.notes ?? null,
      })
      .select('*')
      .single();

    if (orderErr || !orderData) {
      throw new Error(`Gagal membuat pesanan: ${orderErr?.message ?? 'no data'}`);
    }

    const order = orderData as Order;

    const itemRows = params.items.map((item) => ({
      tenant_id: params.tenantId,
      order_id: order.id,
      product_id: item.productId,
      product_name_snapshot: item.productNameSnapshot,
      unit_price_idr: item.unitPriceIdr,
      quantity: item.quantity,
      subtotal_idr: item.subtotalIdr,
    }));

    const { data: itemsData, error: itemsErr } = await supabase
      .from('order_items')
      .insert(itemRows)
      .select('*');

    if (itemsErr || !itemsData) {
      throw new Error(`Gagal menyimpan detail item pesanan: ${itemsErr?.message ?? 'no data'}`);
    }

    return {
      order,
      items: itemsData as OrderItem[],
    };
  }

  public async listOwnerUsers(tenantId: string): Promise<TenantUser[]> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('tenant_users')
      .select('*')
      .eq('tenant_id', tenantId);

    if (error) {
      throw new Error(`Gagal mengambil daftar owner/staf: ${error.message}`);
    }
    return (data ?? []) as TenantUser[];
  }

  public async createDraftTransaction(params: CreateDraftTransactionParams): Promise<Transaction> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('transactions')
      .insert({
        tenant_id: params.tenantId,
        type: params.type,
        category: params.category,
        amount_idr: params.amountIdr,
        payment_method: params.paymentMethod,
        description: params.description,
        receipt_url: params.receiptUrl ?? null,
        status: 'draft',
        recorded_by_phone: params.recordedByPhone,
        transaction_date: params.transactionDate,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal menyimpan draft transaksi kas: ${error?.message ?? 'no data'}`);
    }
    return data as Transaction;
  }

  public async resolveDraftTransaction(
    tenantId: string,
    transactionId: string,
    nextStatus: Extract<TransactionStatus, 'confirmed' | 'void'>,
  ): Promise<Transaction | null> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('transactions')
      .update({ status: nextStatus })
      .eq('id', transactionId)
      .eq('tenant_id', tenantId)
      .eq('status', 'draft')
      .select('*')
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal memperbarui status transaksi: ${error.message}`);
    }
    return (data as Transaction | null) ?? null;
  }

  public async listConfirmedTransactions(
    tenantId: string,
    startDate: string,
    endDate: string,
  ): Promise<Transaction[]> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('status', 'confirmed')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate)
      .order('transaction_date', { ascending: true });

    if (error) {
      throw new Error(`Gagal mengambil ringkasan transaksi: ${error.message}`);
    }
    return (data ?? []) as Transaction[];
  }
}
