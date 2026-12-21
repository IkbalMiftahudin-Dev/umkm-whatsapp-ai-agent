'use client';

import { formatRupiah, type Order, type OrderItem, type OrderStatus } from '@umkm/shared';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';

interface OrderWithItems extends Order {
  order_items?: OrderItem[];
}

export default function PesananPage() {
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: OrderWithItems[] }>('/api/admin/orders');
      setOrders(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pesanan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    setError(null);
    try {
      await apiRequest(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status pesanan');
    }
  }

  function handleExportCsv() {
    downloadCsv(
      `daftar-pesanan-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        { key: 'order_code', label: 'Kode Order' },
        { key: 'customer_name', label: 'Pelanggan' },
        { key: 'customer_phone', label: 'No WA' },
        { key: 'total_amount_idr', label: 'Total (IDR)' },
        { key: 'status', label: 'Status' },
        { key: 'created_at', label: 'Waktu' },
      ],
      orders.map((o) => ({ ...o })),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Daftar Pesanan Pelanggan</h1>
          <p className="text-sm text-muted-foreground">
            Pesanan yang dibuat oleh Customer Agent WhatsApp dengan harga resmi server.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={orders.length === 0}>
          Export CSV
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Pesanan Terbaru ({orders.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Memuat daftar pesanan...</p>
          ) : orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada pesanan pelanggan.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Kode</th>
                    <th className="py-2 pr-3">Pelanggan</th>
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 pr-3">Total</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Ubah Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">{o.order_code}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{o.customer_name ?? '-'}</div>
                        <div className="font-mono text-xs text-muted-foreground">{o.customer_phone}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-muted-foreground">
                        {(o.order_items ?? [])
                          .map((i) => `${i.product_name_snapshot} x${i.quantity}`)
                          .join(', ') || '-'}
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{formatRupiah(o.total_amount_idr)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            o.status === 'paid'
                              ? 'success'
                              : o.status === 'pending_payment'
                                ? 'warning'
                                : o.status === 'cancelled'
                                  ? 'destructive'
                                  : 'secondary'
                          }
                        >
                          {o.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          {o.status !== 'paid' && (
                            <Button
                              size="sm"
                              onClick={() => handleStatusChange(o.id, 'paid')}
                            >
                              Tandai Lunas
                            </Button>
                          )}
                          {o.status !== 'cancelled' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleStatusChange(o.id, 'cancelled')}
                            >
                              Batalkan
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
