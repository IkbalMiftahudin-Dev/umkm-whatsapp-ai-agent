import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Agent UMKM — Dashboard Admin',
  description: 'Dashboard administrasi AI Agent WhatsApp & Pembukuan Otomatis UMKM.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <header className="border-b bg-white">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
            <span className="font-semibold tracking-tight">AI Agent UMKM</span>
            <span className="text-xs text-muted-foreground">Tahap 1 — Fondasi Sistem</span>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
