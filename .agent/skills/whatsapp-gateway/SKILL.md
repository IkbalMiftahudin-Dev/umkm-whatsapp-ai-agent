---
name: whatsapp-gateway
description: Panduan integrasi webhook WhatsApp untuk WhatsApp Cloud API (resmi Meta) dan WAHA (prototyping lokal), meliputi verifikasi HMAC signature, idempotency berbasis Redis, message debouncing 3-5 detik, dan handling media multimodal.
---

# WhatsApp Gateway & Webhook Integration

Skill ini mengatur standar implementasi gateway WhatsApp agar sistem tahan terhadap retry webhook, pesan beruntun dari user, perbedaan provider (Meta Cloud API vs WAHA), serta pemrosesan media multimodal.

## 1. Adapter Pattern & Kontrak Webhook (Meta Cloud API & WAHA)

Pisahkan integrasi provider di balik satu antarmuka `WhatsAppAdapter` dengan kontrak internal yang seragam (`NormalizedInboundMessage`):

- **Field wajib `NormalizedInboundMessage`**:
  - `provider`: `'meta_cloud' | 'waha'`
  - `messageId`: ID unik pesan dari provider
  - `receiverPhone`: nomor WhatsApp bisnis penerima (format E.164 tanpa `+`, digunakan untuk lookup `tenant_id`)
  - `senderPhone`: nomor WhatsApp pengirim (format E.164 tanpa `+`)
  - `timestamp`: UNIX timestamp pesan
  - `type`: `'text' | 'image' | 'audio' | 'document' | 'unknown'`
  - `text`: isi teks atau caption media (opsional)
  - `media`: metadata media (`mediaId` atau `mediaUrl`, `mimeType`) jika ada

- **WhatsApp Cloud API (Resmi Meta)**:
  - Endpoint `GET /webhook/whatsapp`: verifikasi `hub.mode === 'subscribe'` dan kecocokan `hub.verify_token`, lalu kembalikan `hub.challenge`.
  - Endpoint `POST /webhook/whatsapp`: parsing `entry[].changes[].value.messages[]` dan `metadata.display_phone_number` / `phone_number_id`.
  - Selalu kembalikan HTTP `200 OK` secepat mungkin (proses AI secara asinkron/background) agar Meta tidak melakukan timeout & retry berulang.

- **WAHA (WhatsApp HTTP API — Prototyping Lokal)**:
  - Endpoint `POST /webhook/waha`: tangani event `message` (abaikan pesan `fromMe: true` untuk mencegah infinite loop).
  - Normalisasi JID WAHA (contoh: `6281234567890@c.us` -> `6281234567890`).
  - Lindungi endpoint WAHA dengan secret header / webhook key yang dikonfigurasi via environment variable.

## 2. Verifikasi HMAC Signature (Wajib untuk Meta Cloud API)

Setiap request `POST` ke webhook resmi Meta **WAJIB** diverifikasi menggunakan header `X-Hub-Signature-256` sebelum payload diproses:

- Ambil **raw request body** (buffer/string mentah sebelum JSON parsing).
- Hitung HMAC-SHA256 menggunakan `META_APP_SECRET`:
  `expected = "sha256=" + hmacSha256(rawBody, META_APP_SECRET).toHex()`
- Bandingkan dengan header `X-Hub-Signature-256` menggunakan **`crypto.timingSafeEqual`** (cegah timing attack).
- Jika header hilang atau signature tidak cocok, langsung tolak dengan HTTP `401 Unauthorized` atau `403 Forbidden`.

## 3. Idempotency Key di Redis (Anti Duplikasi)

Provider WhatsApp (terutama Meta) sering mengirim ulang (*retry*) event webhook yang sama. Untuk mencegah order atau pencatatan pembukuan ganda:

- Gunakan Redis atomic set:
  `SET wa:idemp:{tenant_id}:{message_id} "1" NX EX 86400` (TTL minimal 24 jam).
- Jika perintah mengembalikan `null` / gagal set (key sudah ada), anggap pesan sebagai duplikat, log singkat, dan langsung kembalikan `200 OK` tanpa memproses ulang.

## 4. Message Debouncing 3–5 Detik di Redis

Pengguna WhatsApp sering mengirim pesan terpotong-potong secara beruntun (misal: *"Halo kak"*, *"mau pesan"*, *"kopi susu 2"* dalam 3 detik). Jangan panggil LLM untuk setiap potongan pesan:

- Gunakan buffer di Redis per sesi pengirim:
  - Buffer list key: `wa:debounce:buf:{tenant_id}:{sender_phone}` (append pesan masuk dengan `RPUSH`).
  - Token/timer key: `wa:debounce:token:{tenant_id}:{sender_phone}` dengan TTL **3–5 detik** (misal `4000ms`), menyimpan `latestToken` (UUID/timestamp).
- Alur eksekusi:
  1. Setiap pesan masuk ditambahkan ke buffer list dan memperbarui `latestToken`.
  2. Jadwalkan eksekusi tertunda (delayed job / timer) selama 3–5 detik membawa `token` saat pesan diterima.
  3. Saat timer selesai, cek apakah `token` masih sama dengan `latestToken` di Redis.
     - Jika **berbeda**: berarti ada pesan baru yang masuk setelahnya; batalkan eksekusi ini.
     - Jika **sama**: ambil seluruh isi buffer secara atomik (`LRANGE` + `DEL` via Lua script / transaksi), gabungkan teks (dipisahkan newline) dan lampiran media, lalu kirim sebagai **satu konteks utuh** ke AI Agent (Gemini 2.5 Flash).

## 5. Handling Media Multimodal (Foto Struk, Bukti Transfer, Voice Note)

Untuk memproses foto struk/nota, bukti transfer, dan voice note dengan **Gemini 2.5 Flash**:

- **Download Media**:
  - **Meta Cloud API**: lakukan `GET https://graph.facebook.com/v21.0/{media_id}` dengan Bearer token untuk mendapatkan temporary download URL, lalu unduh binary file dengan Bearer token yang sama.
  - **WAHA**: unduh binary file dari `mediaUrl` yang disertakan pada payload (dengan header API key WAHA jika diaktifkan).
- **Validasi Keamanan Media**:
  - Batasi tipe MIME yang diizinkan: gambar (`image/jpeg`, `image/png`, `image/webp`) dan audio (`audio/ogg`, `audio/mpeg`, `audio/mp4`, `audio/wav`).
  - Batasi ukuran file maksimal (misal 10 MB untuk gambar, 15 MB untuk audio) sebelum diproses.
- **Penerusan ke Model Multimodal**:
  - Konversi binary media menjadi `Buffer` / `Uint8Array` (atau base64 sesuai API Vercel AI SDK) dan sertakan `mimeType` yang akurat dalam `messages` content part (`image` / `file`).
  - Untuk foto struk atau bukti transfer, simpan juga arsip file di object storage (Supabase Storage) dengan path terisolasi `{tenant_id}/receipts/...` agar dapat diaudit pemilik di dashboard.
