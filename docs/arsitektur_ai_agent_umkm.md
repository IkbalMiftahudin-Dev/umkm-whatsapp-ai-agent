# Arsitektur Sistem: AI Agent & Otomasi Pembukuan UMKM (Berbasis Chat)

Dokumen ini berisi rancangan arsitektur teknis untuk membangun platform **Micro-SaaS AI Agent berbasis WhatsApp** bagi pelaku UMKM. Konsep utamanya adalah **"Satu Nomor, Dua Mode"**: sistem bertindak sebagai *Customer Service* saat dihubungi pelanggan, dan berubah menjadi *Asisten Pembukuan* saat dihubungi oleh pemilik toko (*owner*).

---

## 1. Diagram Arsitektur Sistem

Diagram di bawah ini menggambarkan alur komunikasi dari WhatsApp hingga ke *database* dan model AI.

```mermaid
flowchart TD
    User["Pelanggan / Pemilik Toko (WhatsApp)"] <--> WA["WhatsApp Gateway<br/>(Cloud API / WAHA)"]
    WA -->|Webhook POST| API["Backend API<br/>(Node.js / Hono)"]
    
    API <--> Redis[("Redis Cache & Queue<br/>(Debouncing 3-5s)")]
    API --> Router{"Role Router<br/>(Cek Whitelist DB)"}
    
    Router -->|Bukan Whitelist| CustAgent["Customer Agent<br/>(CS & Order)"]
    Router -->|Terdaftar Owner/Staff| OwnerAgent["Owner Agent<br/>(Pembukuan & Stok)"]
    
    CustAgent <--> LLM["LLM Multimodal<br/>(Gemini 2.5 Flash)"]
    OwnerAgent <--> LLM
    
    LLM <-->|Tool Calling| Tools["Backend Tool Handlers<br/>(Validasi & Inject tenant_id)"]
    Tools <--> DB[("PostgreSQL / Supabase<br/>(Multi-Tenant DB)")]
    Tools <--> Storage[("Object Storage<br/>(Foto Struk & QRIS)")]
    
    Admin["Dashboard Web<br/>(Next.js + Tailwind)"] <--> DB
    Admin <--> Storage
```

---

## 2. Alur Kerja Sistem (End-to-End)

1. **Penerimaan Pesan & *Debouncing* (3–5 Detik)**
   * Pesan masuk diterima oleh *endpoint* Webhook di *backend*.
   * Karena pengguna di Indonesia sering mengirim pesan terpotong-potong (*"Kak"*, *"mau tanya"*, *"ini ready?"*), pesan ditahan sementara di **Redis** selama 3–5 detik.
   * Semua pesan beruntun dari nomor yang sama digabung menjadi satu blok teks sebelum dikirim ke AI untuk menghemat biaya token API.
2. **Identifikasi Pengirim (*Role Routing*)**
   * *Backend* mencocokkan nomor pengirim dengan tabel `tenant_users`.
   * Jika cocok dengan *whitelist* pemilik/staf $\rightarrow$ masuk ke **Owner Agent**.
   * Jika tidak terdaftar $\rightarrow$ masuk ke **Customer Agent** (dicek dulu apakah sesi sedang dalam mode `is_human_handover = true`).
3. **Pemrosesan Multimodal**
   * Jika pesan berisi foto struk belanja, bukti transfer, atau *voice note*, *backend* mengunduh media tersebut dan mengirimkannya ke LLM multimodal untuk diekstrak menjadi teks atau JSON terstruktur.
4. **Penalaran AI & *Tool Calling***
   * Teks pengguna + 5–10 riwayat pesan terakhir dikirim ke LLM beserta daftar *tool* sesuai perannya.
   * LLM dilarang mengarang harga, stok, atau omzet; semua data faktual wajib diambil melalui pemanggilan *tool*.
5. **Validasi & Eksekusi Database**
   * *Backend* mengeksekusi fungsi *database* dengan menyuntikkan `tenant_id` secara otomatis.
   * Khusus pencatatan keuangan dari pemilik, sistem menyimpannya dengan status `draft` dan meminta konfirmasi singkat (*"Ya/Batal"*) sebelum masuk ke buku kas permanen (`confirmed`).
6. **Pengiriman Balasan & Memori**
   * Hasil eksekusi dikembalikan ke LLM untuk disusun menjadi bahasa balasan yang natural, dikirim kembali via WhatsApp Gateway, dan disimpan ke tabel `chat_messages`.

---

## 3. Rancangan Fitur MVP

### A. Mode Pelanggan (Customer Agent)

* **Tanya Produk & Cek Stok *Real-Time*:** Menjawab harga, varian, dan ketersediaan barang langsung dari katalog *database*.
* **Pencatatan Order & QRIS:** Menghitung total belanja secara akurat di *backend*, membuat *draft* pesanan, dan mengirim gambar QRIS statis toko.
* ***Human Handover*****:** Menghentikan balasan bot secara otomatis dan meneruskan notifikasi ke pemilik toko jika pelanggan komplain, menawar ekstrem, atau bertanya di luar konteks.

### B. Mode Pemilik Toko (Owner Agent)

* **Catat Kas Santai (Teks, Suara, Foto Struk):** Mengekstrak nominal, kategori, dan metode pembayaran dari chat santai atau foto struk belanja.
* **Update Stok Cepat:** Menambah, mengurangi, atau mengatur ulang stok barang langsung lewat chat.
* **Laporan Instan:** Menjawab pertanyaan omzet, pengeluaran, dan laba bersih harian/mingguan/bulanan.

### C. Dashboard Web Minimalis

* **Manajemen Katalog:** CRUD produk dan *import* cepat via CSV/Excel.
* **Buku Kas & Daftar Order:** Tabel riwayat transaksi (bisa diedit manual) dengan fitur *export* ke Excel/CSV.
* **Pengaturan Toko:** Konfigurasi *whitelist* nomor WA, persona bot, dan *upload* gambar QRIS.

---

## 4. Rekomendasi Tech Stack

| Komponen | Rekomendasi Utama | Alternatif Hemat / Prototipe |
| :--- | :--- | :--- |
| **WhatsApp Gateway** | WhatsApp Cloud API (Resmi Meta) | WAHA / Evolution API (*self-hosted*) |
| **LLM & Multimodal** | Gemini 2.5 Flash | GPT-4o-mini |
| **Backend & Agent** | Node.js (TypeScript) + Hono/Express + Vercel AI SDK | Python + FastAPI + LangGraph |
| **Database Utama** | PostgreSQL (Supabase) | SQLite / Turso |
| **Queue & Cache** | Redis (Upstash) | BullMQ di VPS sendiri |
| **Dashboard Web** | Next.js + Tailwind CSS + shadcn/ui | Laravel + Filament |
| **Hosting / Deploy** | VPS (Hetzner / Biznet Gio) + Docker | Vercel (Web) + Railway (Backend) |

---

## 5. Skema Database PostgreSQL (Multi-Tenant)

Semua nominal uang menggunakan tipe data `BIGINT` (satuan Rupiah penuh tanpa desimal) untuk menghindari kesalahan pembulatan *floating-point*, dan setiap tabel menyertakan `tenant_id` untuk isolasi data antar-UMKM.

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE user_role AS ENUM ('owner', 'staff');
CREATE TYPE order_status AS ENUM ('draft', 'pending_payment', 'paid', 'cancelled');
CREATE TYPE trx_type AS ENUM ('IN', 'OUT');
CREATE TYPE trx_status AS ENUM ('draft', 'confirmed', 'void');

-- 1. Profil Toko UMKM
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_name VARCHAR(150) NOT NULL,
    wa_phone_number_id VARCHAR(100) UNIQUE NOT NULL,
    wa_display_number VARCHAR(30) NOT NULL,
    qris_image_url TEXT,
    bot_persona TEXT DEFAULT 'Ramah, singkat, bahasa Indonesia santai tapi sopan.',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Whitelist Owner & Staf
CREATE TABLE tenant_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    phone_number VARCHAR(30) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role user_role NOT NULL DEFAULT 'owner',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, phone_number)
);

-- 3. Katalog Produk & Stok
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sku VARCHAR(50),
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80),
    price_idr BIGINT NOT NULL CHECK (price_idr >= 0),
    stock INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, sku)
);

-- 4. Pesanan Pelanggan
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_code VARCHAR(30) NOT NULL,
    customer_phone VARCHAR(30) NOT NULL,
    customer_name VARCHAR(100),
    total_amount_idr BIGINT NOT NULL CHECK (total_amount_idr >= 0),
    status order_status NOT NULL DEFAULT 'draft',
    payment_proof_url TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, order_code)
);

-- 5. Detail Item Pesanan
CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    product_name_snapshot VARCHAR(150) NOT NULL,
    unit_price_idr BIGINT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    subtotal_idr BIGINT NOT NULL
);

-- 6. Buku Kas / Pembukuan Otomatis
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    type trx_type NOT NULL,
    category VARCHAR(80) NOT NULL,
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    payment_method VARCHAR(50) DEFAULT 'TUNAI',
    description TEXT NOT NULL,
    receipt_url TEXT,
    status trx_status NOT NULL DEFAULT 'draft',
    recorded_by_phone VARCHAR(30),
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Sesi Chat & Status Human Handover
CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_phone VARCHAR(30) NOT NULL,
    is_human_handover BOOLEAN DEFAULT FALSE,
    handover_reason TEXT,
    last_message_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, contact_phone)
);

-- 8. Riwayat Pesan (Short-Term Memory LLM)
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('user', 'assistant', 'tool')),
    content TEXT NOT NULL,
    media_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Composite Indexes
CREATE INDEX idx_products_tenant_name ON products (tenant_id, name);
CREATE INDEX idx_orders_tenant_status ON orders (tenant_id, status, created_at DESC);
CREATE INDEX idx_trx_tenant_date_status ON transactions (tenant_id, status, transaction_date);
CREATE INDEX idx_chat_messages_session ON chat_messages (session_id, created_at DESC);
```

---

## 6. Definisi JSON Schema (Tool Calling)

Daftar *tool* dipisahkan secara ketat antara pelanggan dan pemilik toko. Parameter `tenant_id` **tidak pernah** diekspos ke LLM, melainkan disuntikkan oleh *backend*.

### A. Tools untuk Customer Agent

```json
[
  {
    "name": "search_products",
    "description": "Cari produk di katalog toko untuk mengecek harga, varian, dan stok real-time.",
    "parameters": {
      "type": "object",
      "properties": {
        "keyword": { "type": "string", "description": "Kata kunci nama produk atau kategori." },
        "only_in_stock": { "type": "boolean", "default": true }
      },
      "required": ["keyword"]
    }
  },
  {
    "name": "create_order_draft",
    "description": "Membuat draft pesanan pelanggan dan menghitung total harga resmi dari database.",
    "parameters": {
      "type": "object",
      "properties": {
        "customer_name": { "type": "string" },
        "items": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "product_id": { "type": "string" },
              "quantity": { "type": "integer", "minimum": 1 }
            },
            "required": ["product_id", "quantity"]
          }
        },
        "notes": { "type": "string" }
      },
      "required": ["items"]
    }
  },
  {
    "name": "escalate_to_human",
    "description": "Hentikan balasan AI dan panggil pemilik toko jika ada komplain, nego ekstrem, atau hal di luar katalog.",
    "parameters": {
      "type": "object",
      "properties": {
        "reason": { "type": "string" },
        "urgency": { "type": "string", "enum": ["low", "medium", "high"] }
      },
      "required": ["reason", "urgency"]
    }
  }
]
```

### B. Tools untuk Owner Agent

```json
[
  {
    "name": "draft_cash_transaction",
    "description": "Mencatat draft pemasukan/pengeluaran kas dari teks, voice note, atau foto struk.",
    "parameters": {
      "type": "object",
      "properties": {
        "type": { "type": "string", "enum": ["IN", "OUT"] },
        "amount_idr": { "type": "integer", "minimum": 1 },
        "category": {
          "type": "string",
          "enum": ["Penjualan", "Bahan Baku", "Operasional", "Gaji", "Pemasaran", "Lainnya"]
        },
        "payment_method": { "type": "string", "enum": ["TUNAI", "QRIS", "TRANSFER"], "default": "TUNAI" },
        "description": { "type": "string" },
        "transaction_date": { "type": "string", "description": "Format YYYY-MM-DD" }
      },
      "required": ["type", "amount_idr", "category", "description"]
    }
  },
  {
    "name": "resolve_draft_transaction",
    "description": "Menyetujui (confirm) atau membatalkan (void) draft transaksi kas setelah pemilik membalas konfirmasi.",
    "parameters": {
      "type": "object",
      "properties": {
        "transaction_id": { "type": "string" },
        "action": { "type": "string", "enum": ["confirm", "void"] }
      },
      "required": ["transaction_id", "action"]
    }
  },
  {
    "name": "update_product_stock",
    "description": "Mengubah jumlah stok produk di database katalog.",
    "parameters": {
      "type": "object",
      "properties": {
        "product_keyword": { "type": "string" },
        "operation": { "type": "string", "enum": ["add", "subtract", "set"] },
        "quantity": { "type": "integer", "minimum": 0 }
      },
      "required": ["product_keyword", "operation", "quantity"]
    }
  },
  {
    "name": "get_financial_summary",
    "description": "Mengambil ringkasan total pemasukan, pengeluaran, dan laba bersih dari transaksi confirmed.",
    "parameters": {
      "type": "object",
      "properties": {
        "start_date": { "type": "string", "description": "YYYY-MM-DD" },
        "end_date": { "type": "string", "description": "YYYY-MM-DD" }
      },
      "required": ["start_date", "end_date"]
    }
  }
]
```

---

## 7. Aturan Keamanan & Anti-Halusinasi Backend

* **Isolasi *Multi-Tenant* Ketat:** Setiap *query* SQL wajib menyertakan klausa `WHERE tenant_id = $1` yang diambil dari sesi *webhook*, bukan dari *output* AI. Aktifkan *Row Level Security* (RLS) di PostgreSQL jika *dashboard* mengakses database langsung.
* **Perhitungan Harga di Server:** AI hanya mengirim `product_id` dan `quantity` saat membuat pesanan. *Backend* yang mengambil `price_idr` dari tabel `products` dan menghitung totalnya.
* **Update Stok Atomik:** Cegah stok minus akibat *race condition* dengan *query* `UPDATE products SET stock = stock - $1 WHERE id = $2 AND tenant_id = $3 AND stock >= $1`.
* **Konteks Waktu di *System Prompt*:** Selalu sisipkan tanggal dan waktu hari ini (WIB) di *System Prompt* agar permintaan relatif seperti *"omzet kemarin"* atau *"minggu ini"* dikonversi ke tanggal yang tepat.
