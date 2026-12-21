import { formatRupiah } from '@umkm/shared';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE_URL } from '@/lib/api';

interface ApiHealthResponse {
  status: 'ok' | 'degraded';
  waProvider: string;
  checks: {
    server: string;
    redis: { ok: boolean; latencyMs?: number; error?: string };
  };
}

interface OverviewResponse {
  tenant: {
    id: string;
    business_name: string;
    wa_display_number: string;
  };
  metrics: {
    active_products: number;
    pending_orders: number;
    active_handovers: number;
    total_in_idr: number;
    total_out_idr: number;
    net_profit_idr: number;
  };
}

async function fetchServerData() {
  const [healthRes, overviewRes] = await Promise.allSettled([
    fetch(`${API_BASE_URL}/health`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }).then(
      (r) => r.json() as Promise<ApiHealthResponse>,
    ),
    fetch(`${API_BASE_URL}/api/admin/overview`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    }).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as OverviewResponse;
    }),
  ]);

  return {
    health: healthRes.status === 'fulfilled' ? healthRes.value : null,
    overview: overviewRes.status === 'fulfilled' ? overviewRes.value : null,
  };
}

export default async function HomePage() {
  const { health, overview } = await fetchServerData();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {overview?.tenant.business_name ?? 'Dashboard AI Agent UMKM'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {overview
              ? `Nomor WA Bisnis: ${overview.tenant.wa_display_number}`
              : 'Ringkasan operasional, pembukuan, dan status koneksi backend.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={health?.status === 'ok' ? 'success' : 'destructive'}>
            API: {health ? health.status.toUpperCase() : 'OFFLINE'}
          </Badge>
          {health && (
            <Badge variant={health.checks.redis.ok ? 'success' : 'warning'}>
              Redis: {health.checks.redis.ok ? `OK (${health.checks.redis.latencyMs ?? 0}ms)` : 'OFFLINE'}
            </Badge>
          )}
        </div>
      </div>

      {overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Pemasukan (Confirmed)</CardDescription>
              <CardTitle className="text-2xl text-emerald-700">
                {formatRupiah(overview.metrics.total_in_idr)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Akumulasi kas masuk terkonfirmasi di buku kas.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Pengeluaran (Confirmed)</CardDescription>
              <CardTitle className="text-2xl text-rose-700">
                {formatRupiah(overview.metrics.total_out_idr)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Akumulasi kas keluar terkonfirmasi di buku kas.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Laba Bersih (Confirmed)</CardDescription>
              <CardTitle className="text-2xl">
                {formatRupiah(overview.metrics.net_profit_idr)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Selisih pemasukan dikurangi pengeluaran terkonfirmasi.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Produk Aktif</CardDescription>
              <CardTitle className="text-2xl">{overview.metrics.active_products}</CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link href="/katalog">Kelola Katalog</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pesanan Menunggu Pembayaran</CardDescription>
              <CardTitle className="text-2xl">{overview.metrics.pending_orders}</CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link href="/pesanan">Lihat Pesanan</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Sesi Human Handover Aktif</CardDescription>
              <CardTitle className="text-2xl text-amber-700">
                {overview.metrics.active_handovers}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link href="/pengaturan">Kelola Handover</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Backend API Belum Terjangkau</CardTitle>
            <CardDescription>Target: {API_BASE_URL}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Jalankan <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">npm run dev:api</code>{' '}
              di terminal lalu muat ulang halaman ini untuk menampilkan data live dari Supabase.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/">Muat Ulang</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
