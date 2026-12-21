---
name: umkm-domain-rules
description: Aturan bisnis inti untuk AI Agent WhatsApp & Pembukuan Otomatis UMKM, mencakup dual-mode routing (Owner vs Customer), anti-halusinasi harga, validasi pembukuan draft-to-confirmed, pengurangan stok atomik, dan eskalasi human handover.
---

# UMKM Domain Rules

Skill ini mendefinisikan aturan domain wajib saat merancang alur percakapan AI, tool calling, service layer, dan query database untuk aplikasi AI Agent UMKM.

## 1. Dual-Mode Routing (Owner Agent vs Customer Agent)

Setiap pesan masuk yang sudah dinormalisasi nomor pengirimnya (format E.164 tanpa `+`, misal `6281234567890`) dan sudah diketahui `tenant_id`-nya wajib di-route berdasarkan whitelist tabel `tenant_users`:

- **Owner Agent** (jika `(tenant_id, phone_number)` terdaftar aktif di `tenant_users`):
  - Memiliki akses ke tool operasional internal:
    - Pencatatan kas masuk/keluar (pembukuan) dari teks, foto struk, maupun voice note.
    - Update stok produk & manajemen katalog.
    - Cek ringkasan omzet, pengeluaran, laba kotor, dan daftar pesanan terbaru.
- **Customer Agent** (jika nomor pengirim TIDAK ada di `tenant_users`):
  - Hanya memiliki akses ke tool layanan pelanggan:
    - Pencarian & pengecekan katalog produk beserta ketersediaan stok.
    - Pembuatan order / pesanan baru.
    - Pengecekan status pesanan milik nomor tersebut.
    - Eskalasi ke admin manusia (*human handover*).
  - **DILARANG** mengekspos tool pembukuan, omzet, atau mutasi stok administratif ke Customer Agent.

## 2. Anti-Halusinasi Harga (Server-Side Pricing)

LLM tidak pernah dipercaya untuk menghitung atau menentukan harga transaksi:

- Tool pembuatan order / kalkulasi keranjang **hanya menerima** `product_id` dan `quantity` (serta catatan opsional) dari LLM.
- **DILARANG** menerima parameter `price`, `unit_price`, `subtotal`, atau `total_amount` dari output LLM.
- Backend wajib melakukan query harga resmi (`BIGINT`) dari tabel `products` berdasarkan `(tenant_id, product_id)` dan menghitung `subtotal` serta `total_amount` sepenuhnya di server.
- Jawaban harga yang dikirim kembali ke pelanggan harus selalu bersumber dari hasil kalkulasi backend.

## 3. Validasi Pembukuan (`draft` -> `confirmed`)

Setiap pencatatan transaksi kas (pemasukan maupun pengeluaran) yang berasal dari chat teks, ekstraksi foto struk/nota, atau transkripsi voice note pemilik UMKM wajib mengikuti alur dua tahap:

1. **Simpan sebagai `draft`**:
   - Ekstrak nominal (`BIGINT`), jenis transaksi (`income` / `expense`), kategori, tanggal, dan deskripsi.
   - Simpan record ke database dengan status `draft`.
   - Balas pesan pemilik dengan ringkasan detail transaksi yang terdeteksi dan minta konfirmasi eksplisit (contoh: *"Apakah pencatatan ini sudah benar? Balas YA untuk konfirmasi atau sebutkan bagian yang perlu diubah."*).
2. **Konfirmasi ke `confirmed`**:
   - Hanya ubah status menjadi `confirmed` setelah pemilik memberikan konfirmasi eksplisit (atau mengedit lalu mengonfirmasi).
   - Laporan omzet, pengeluaran, dan saldo kas resmi hanya menghitung record berstatus `confirmed`.

## 4. Pengurangan Stok Atomik (Anti Race Condition)

Untuk mencegah stok minus akibat pesanan bersamaan (*race condition*), pengurangan stok **DILARANG** menggunakan pola *read-then-write* di aplikasi. Wajib menggunakan query SQL atomik di PostgreSQL:

```sql
UPDATE products
SET stock = stock - $1,
    updated_at = NOW()
WHERE id = $2
  AND tenant_id = $3
  AND stock >= $1
RETURNING id, name, stock;
```

- Jika query mengembalikan `0 rows`, batalkan/rollback transaksi order dan informasikan bahwa stok tidak mencukupi.
- Bungkus pembuatan order, order items, dan pengurangan stok dalam satu **database transaction** agar konsisten.

## 5. Eskalasi & Human Handover

AI harus tahu kapan harus berhenti menjawab dan menyerahkan percakapan ke manusia:

- Trigger eskalasi otomatis ketika:
  - Pelanggan mengajukan komplain, refund, retur, atau menunjukkan sentimen marah/frustrasi.
  - Pertanyaan di luar katalog, di luar kebijakan toko, atau membutuhkan negosiasi khusus (harga grosir custom, pengiriman khusus, dll.).
  - Pelanggan secara eksplisit meminta berbicara dengan admin/manusia.
- Aksi wajib saat eskalasi:
  - Set `is_human_handover = true` pada tabel `chat_sessions` untuk `(tenant_id, customer_phone)`.
  - Kirim pesan sopan bahwa percakapan telah diteruskan ke admin toko.
  - Selama `is_human_handover = true`, webhook pipeline **tidak boleh** memicu balasan otomatis dari AI sampai admin menonaktifkan mode handover di dashboard.
