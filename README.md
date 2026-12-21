# AI Agent & Otomasi Pembukuan UMKM (Berbasis Chat)

Platform Micro-SaaS AI Agent berbasis WhatsApp untuk pelaku UMKM dengan konsep **"Satu Nomor, Dua Mode"**:
- **Customer Agent**: menjawab pertanyaan katalog/stok real-time, membuat order dengan perhitungan harga di server, dan *human handover*.
- **Owner Agent**: mencatat pembukuan kas (teks, foto struk, voice note) dengan alur konfirmasi `draft` -> `confirmed`, update stok cepat, dan laporan keuangan instan.

## Struktur Proyek

- `.agent/` — Global rules & Agent Skills proyek.
- `docs/` — Dokumen arsitektur teknis ([arsitektur_ai_agent_umkm.md](docs/arsitektur_ai_agent_umkm.md)).
- `src/shared` (`@umkm/shared`) — Shared TypeScript types, Zod schemas, normalisasi nomor WA (E.164 tanpa `+`), dan formatter Rupiah (`BIGINT`).
- `src/api` (`@umkm/api`) — Backend Node.js + Hono + Vercel AI SDK (Gemini 2.5 Flash) + Supabase + Redis.
- `src/web` (`@umkm/web`) — Dashboard admin Next.js (App Router) + Tailwind CSS + shadcn/ui.
- `supabase/` — Migrasi PostgreSQL multi-tenant (RLS + fungsi stok atomik) & seed data.

## Quick Start

1. Salin `.env.example` menjadi `.env` dan isi kredensial Supabase, Redis, Gemini, serta WhatsApp Gateway.
2. Jalankan `npm install` di root proyek.
3. Jalankan backend & dashboard:
   - `npm run dev:api`
   - `npm run dev:web`
4. Verifikasi kode:
   - `npm run typecheck`
   - `npm run test`
