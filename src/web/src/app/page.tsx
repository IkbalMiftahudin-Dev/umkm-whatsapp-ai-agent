import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface ApiHealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  waProvider: string;
  timestamp: string;
  checks: {
    server: string;
    redis: {
      ok: boolean;
      latencyMs?: number;
      error?: string;
    };
  };
}

async function fetchApiHealth(apiBaseUrl: string): Promise<{
  reachable: boolean;
  data?: ApiHealthResponse;
  error?: string;
}> {
  try {
    const res = await fetch(`${apiBaseUrl}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    const data = (await res.json()) as ApiHealthResponse;
    return { reachable: true, data };
  } catch (err) {
    return {
      reachable: false,
      error: err instanceof Error ? err.message : 'Tidak dapat terhubung ke backend API',
    };
  }
}

export default async function HomePage() {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3002';
  const health = await fetchApiHealth(apiBaseUrl);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          Dashboard AI Agent &amp; Pembukuan Otomatis UMKM
        </h1>
        <p className="text-sm text-muted-foreground">
          Fondasi monorepo aktif. Halaman ini memantau status koneksi awal ke backend API.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Status Koneksi Backend API</CardTitle>
          <CardDescription>Endpoint target: {apiBaseUrl}/health</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {health.reachable && health.data ? (
            <div className="grid gap-2 text-sm">
              <div className="flex items-center justify-between rounded-md border bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Status API</span>
                <span
                  className={
                    health.data.status === 'ok'
                      ? 'font-semibold text-emerald-600'
                      : 'font-semibold text-amber-600'
                  }
                >
                  {health.data.status.toUpperCase()}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-md border bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Redis Ping</span>
                <span
                  className={
                    health.data.checks.redis.ok
                      ? 'font-semibold text-emerald-600'
                      : 'font-semibold text-rose-600'
                  }
                >
                  {health.data.checks.redis.ok
                    ? `OK (${health.data.checks.redis.latencyMs ?? 0} ms)`
                    : `OFFLINE (${health.data.checks.redis.error ?? 'error'})`}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-md border bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">WhatsApp Provider</span>
                <span className="font-mono text-xs">{health.data.waProvider}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              <p className="font-medium">Backend API belum terjangkau.</p>
              <p className="mt-1 text-xs opacity-90">
                Jalankan <code className="font-mono">npm run dev:api</code> lalu muat ulang halaman
                ini. ({health.error})
              </p>
            </div>
          )}

          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/">Cek Ulang Status</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
