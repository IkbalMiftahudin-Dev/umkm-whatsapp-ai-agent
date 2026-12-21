# Panduan Deploy Produksi — AI Agent & Otomasi UMKM

Dokumen ini menjelaskan 2 opsi deploy produksi yang direkomendasikan sesuai `docs/arsitektur_ai_agent_umkm.md`.

---

## Opsi A: Vercel (Web) + Railway / Render (API) — Paling Praktis

### 1. Deploy Backend API (`@umkm/api`) ke Railway / Render
1. Hubungkan repository GitHub `umkm-whatsapp-ai-agent`.
2. Pilih build via **Dockerfile** dan arahkan Dockerfile path ke `Dockerfile.api`.
3. Set seluruh environment variables di dashboard Railway/Render:
   - `NODE_ENV=production`
   - `PORT=3002`
   - `CORS_ORIGINS=https://<domain-vercel-anda>.vercel.app`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `REDIS_URL` (Upstash Redis `rediss://...`)
   - `GEMINI_API_KEY` (Google AI Studio `AIza...`)
   - `WA_PROVIDER=meta_cloud`
   - `META_WA_TOKEN`, `META_WA_VERIFY_TOKEN`, `META_WA_APP_SECRET`
4. Setelah deploy selesai, uji endpoint `GET https://<domain-api>/health` — pastikan `"status": "ok"`.

### 2. Deploy Dashboard Web (`@umkm/web`) ke Vercel
1. Import repository GitHub yang sama di Vercel.
2. Set **Root Directory** ke `src/web` (atau biarkan monorepo root dengan Build Command `npm run build --workspace=@umkm/web` dan Output Directory `src/web/.next`).
3. Tambahkan Environment Variable:
   - `NEXT_PUBLIC_API_URL=https://<domain-api-railway-anda>`
4. Klik **Deploy**.

### 3. Hubungkan WhatsApp Cloud API (Meta)
1. Buka **Meta for Developers -> WhatsApp -> Configuration -> Webhook**.
2. Callback URL: `https://<domain-api>/webhook/whatsapp`
3. Verify Token: sama persis dengan `META_WA_VERIFY_TOKEN`.
4. Subscribe ke field **`messages`**.
5. Pastikan kolom `tenants.wa_phone_number_id` di Supabase diisi dengan **Phone Number ID** resmi dari dashboard Meta.

---

## Opsi B: VPS (Hetzner / Biznet Gio) + Docker Compose

1. Clone repo ke VPS dan salin `.env.example` menjadi `.env` (isi semua kredensial produksi + `CORS_ORIGINS` + `NEXT_PUBLIC_API_URL`).
2. Build dan jalankan container:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
3. Pasang reverse proxy (Caddy atau Nginx + Let's Encrypt) untuk mengarahkan HTTPS domain ke port `3000` (web) dan `3002` (API).

---

## Checklist Keamanan Sebelum Go-Live
- [ ] Rotate `SUPABASE_SERVICE_ROLE_KEY` dan `GEMINI_API_KEY` khusus produksi.
- [ ] Pastikan `CORS_ORIGINS` hanya mengizinkan domain dashboard produksi.
- [ ] Pastikan `META_WA_APP_SECRET` terisi agar verifikasi HMAC-SHA256 aktif 100%.
- [ ] Pastikan seluruh 8 tabel di Supabase aktif **Row Level Security (RLS)**.
