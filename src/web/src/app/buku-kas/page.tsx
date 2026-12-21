'use client';

import { formatRupiah, type Transaction } from '@umkm/shared';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';

export default function BukuKasPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    type: 'IN' as 'IN' | 'OUT',
    category: 'Penjualan',
    amount_idr: '',
    payment_method: 'TUNAI',
    description: '',
  });

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const res = await apiRequest<{ data: Transaction[] }>(`/api/admin/transactions${qs}`);
      setTransactions(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat buku kas');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/admin/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          amount_idr: Number(form.amount_idr),
          status: 'confirmed',
        }),
      });
      setForm({ ...form, amount_idr: '', description: '' });
      await loadTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi');
    }
  }

  async function handleStatusChange(id: string, status: 'confirmed' | 'void') {
    setError(null);
    try {
      await apiRequest(`/api/admin/transactions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status');
    }
  }

  function handleExportCsv() {
    downloadCsv(
      `buku-kas-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        { key: 'transaction_date', label: 'Tanggal' },
        { key: 'type', label: 'Jenis' },
        { key: 'category', label: 'Kategori' },
        { key: 'amount_idr', label: 'Nominal (IDR)' },
        { key: 'payment_method', label: 'Metode' },
        { key: 'description', label: 'Keterangan' },
        { key: 'status', label: 'Status' },
      ],
      transactions.map((t) => ({ ...t })),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Buku Kas &amp; Pembukuan</h1>
          <p className="text-sm text-muted-foreground">
            Transaksi dari chat WA masuk sebagai <strong>draft</strong> sampai dikonfirmasi.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={transactions.length === 0}>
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
          <CardTitle>Catat Transaksi Manual</CardTitle>
          <CardDescription>Langsung tercatat sebagai confirmed di buku kas.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as 'IN' | 'OUT' })}
            >
              <option value="IN">Pemasukan (IN)</option>
              <option value="OUT">Pengeluaran (OUT)</option>
            </select>
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {['Penjualan', 'Bahan Baku', 'Operasional', 'Gaji', 'Pemasaran', 'Lainnya'].map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <Input
              required
              type="number"
              min={1}
              step={1}
              placeholder="Nominal IDR *"
              value={form.amount_idr}
              onChange={(e) => setForm({ ...form, amount_idr: e.target.value })}
            />
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={form.payment_method}
              onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
            >
              <option value="TUNAI">TUNAI</option>
              <option value="QRIS">QRIS</option>
              <option value="TRANSFER">TRANSFER</option>
            </select>
            <Input
              required
              placeholder="Keterangan *"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <div className="sm:col-span-2 lg:col-span-5">
              <Button type="submit">Simpan Transaksi</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Riwayat Transaksi ({transactions.length})</CardTitle>
          <div className="flex gap-1">
            {['all', 'draft', 'confirmed', 'void'].map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'default' : 'outline'}
                onClick={() => setStatusFilter(st)}
              >
                {st.toUpperCase()}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Memuat transaksi...</p>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada transaksi.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Tanggal</th>
                    <th className="py-2 pr-3">Jenis</th>
                    <th className="py-2 pr-3">Kategori</th>
                    <th className="py-2 pr-3">Keterangan</th>
                    <th className="py-2 pr-3">Nominal</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{t.transaction_date}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={t.type === 'IN' ? 'success' : 'destructive'}>{t.type}</Badge>
                      </td>
                      <td className="py-2.5 pr-3">{t.category}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {t.description} <span className="text-xs">({t.payment_method})</span>
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{formatRupiah(t.amount_idr)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            t.status === 'confirmed'
                              ? 'success'
                              : t.status === 'draft'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {t.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        {t.status === 'draft' && (
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => handleStatusChange(t.id, 'confirmed')}
                            >
                              Konfirmasi
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleStatusChange(t.id, 'void')}
                            >
                              Void
                            </Button>
                          </div>
                        )}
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
