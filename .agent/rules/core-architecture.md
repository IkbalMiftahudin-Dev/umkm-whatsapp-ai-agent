---
trigger: always_on
---

# Core Architecture & Global Rules — AI Agent WhatsApp & Pembukuan Otomatis UMKM

Aturan ini **selalu aktif** untuk seluruh pengembangan di proyek ini. Setiap kode, skema database, API, dan integrasi AI wajib mematuhi seluruh ketentuan di bawah ini.

## 1. Tech Stack Utama

- **Bahasa Pemrograman**: TypeScript (strict mode) di seluruh codebase (backend & frontend).
- **Webhook & AI Backend**: Node.js dengan **Hono** atau **Express**.
- **Dashboard Web**: **Next.js (App Router)** + **Tailwind CSS** + **shadcn/ui**.
- **Database & Cache**: **PostgreSQL (Supabase)** untuk data persisten dan **Redis** untuk idempotency, debouncing pesan, rate limiting, serta session/cache.
- **AI & Orchestration**: **Vercel AI SDK** dengan model utama **Gemini 2.5 Flash** (termasuk kemampuan multimodal untuk membaca foto struk/bukti transfer dan voice note).

## 2. Aturan Ketat Multi-Tenant & Keamanan

- **Isolasi Data Wajib**: Setiap tabel bisnis di PostgreSQL WAJIB memiliki kolom `tenant_id` (foreign key ke tabel `tenants`) dengan index yang sesuai.
- **Row Level Security (RLS)**: RLS WAJIB diaktifkan (`ENABLE ROW LEVEL SECURITY`) pada seluruh tabel yang memiliki `tenant_id`, dengan policy ketat berdasarkan `tenant_id`.
- **Injeksi `tenant_id` di Backend**: `tenant_id` WAJIB diselesaikan dan disuntikkan langsung oleh layer backend berdasarkan nomor WhatsApp penerima webhook (business/receiver phone number) atau sesi autentikasi dashboard.
- **Larangan Parameter `tenant_id` pada LLM**: **DILARANG KERAS** menjadikan `tenant_id` sebagai parameter input pada schema Tool Calling / Function Calling LLM atau prompt yang dapat dimanipulasi user. Context `tenant_id` hanya boleh di-bind melalui closure/context server saat eksekusi tool.

## 3. Aturan Tipe Data & Standar Format

- **Nominal Uang (Rupiah / IDR)**:
  - Semua kolom nominal uang (harga, subtotal, total, kas masuk/keluar, saldo) WAJIB menggunakan tipe data **`BIGINT`** di PostgreSQL (integer tanpa desimal / tanpa `FLOAT`, `DOUBLE`, atau `NUMERIC` desimal).
  - Di TypeScript, pastikan handling angka konsisten (integer/BigInt) tanpa pembulatan floating-point.
- **Nomor WhatsApp**:
  - Semua nomor WhatsApp (pengirim, penerima, whitelist owner, customer) WAJIB disimpan dan diproses dalam format **E.164 tanpa tanda plus (`+`)**.
  - Contoh valid: `6281234567890` (bukan `+6281234567890`, `081234567890`, atau `62812-3456-7890`).
  - Lakukan normalisasi nomor pada entry point webhook dan API sebelum query database.
