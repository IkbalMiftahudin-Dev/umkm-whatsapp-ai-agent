'use client';

import { formatRupiah, type Product } from '@umkm/shared';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';
import { parseProductsCsv } from '@/lib/csv';

interface ProductFormState {
  id?: string;
  sku: string;
  name: string;
  category: string;
  price_idr: string;
  stock: string;
  description: string;
}

const EMPTY_FORM: ProductFormState = {
  sku: '',
  name: '',
  category: '',
  price_idr: '',
  stock: '0',
  description: '',
};

export default function KatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: Product[] }>('/api/admin/products');
      setProducts(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat produk');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload = {
        sku: form.sku || null,
        name: form.name,
        category: form.category || null,
        price_idr: Number(form.price_idr),
        stock: Number(form.stock),
        description: form.description || null,
      };

      if (form.id) {
        await apiRequest(`/api/admin/products/${form.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setMessage('Produk berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setMessage('Produk baru berhasil ditambahkan.');
      }

      setForm(EMPTY_FORM);
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan produk');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Hapus produk ini dari katalog?')) return;
    setError(null);
    try {
      await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' });
      setMessage('Produk dihapus.');
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus produk');
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      const text = await file.text();
      const items = parseProductsCsv(text);
      const res = await apiRequest<{ imported: number }>('/api/admin/products/import', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setMessage(`Berhasil mengimpor ${res.imported} produk dari CSV.`);
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import CSV gagal');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Katalog Produk &amp; Stok</h1>
          <p className="text-sm text-muted-foreground">
            Sumber harga &amp; stok resmi untuk Customer Agent (anti-halusinasi harga).
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-slate-50">
          <span>Import CSV</span>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
        </label>
      </div>

      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{form.id ? 'Edit Produk' : 'Tambah Produk Baru'}</CardTitle>
          <CardDescription>
            Format CSV import: <code className="font-mono">sku,name,category,price_idr,stock,description</code>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              placeholder="SKU (opsional, misal KSA-001)"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
            <Input
              required
              placeholder="Nama Produk *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              placeholder="Kategori (misal Kopi, Makanan)"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <Input
              required
              type="number"
              min={0}
              step={1}
              placeholder="Harga Rupiah (BIGINT, tanpa desimal) *"
              value={form.price_idr}
              onChange={(e) => setForm({ ...form, price_idr: e.target.value })}
            />
            <Input
              required
              type="number"
              min={0}
              step={1}
              placeholder="Stok *"
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
            <Input
              placeholder="Deskripsi singkat"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={saving}>
                {saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambah Produk'}
              </Button>
              {form.id && (
                <Button type="button" variant="outline" onClick={() => setForm(EMPTY_FORM)}>
                  Batal Edit
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daftar Produk ({products.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Memuat katalog...</p>
          ) : products.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada produk di katalog.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">Nama Produk</th>
                    <th className="py-2 pr-3">Kategori</th>
                    <th className="py-2 pr-3">Harga</th>
                    <th className="py-2 pr-3">Stok</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{p.sku ?? '-'}</td>
                      <td className="py-2.5 pr-3 font-medium">{p.name}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">{p.category ?? '-'}</td>
                      <td className="py-2.5 pr-3 font-medium">{formatRupiah(p.price_idr)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={p.stock > 0 ? 'success' : 'destructive'}>{p.stock}</Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setForm({
                                id: p.id,
                                sku: p.sku ?? '',
                                name: p.name,
                                category: p.category ?? '',
                                price_idr: String(p.price_idr),
                                stock: String(p.stock),
                                description: p.description ?? '',
                              })
                            }
                          >
                            Edit
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => handleDelete(p.id)}>
                            Hapus
                          </Button>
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
