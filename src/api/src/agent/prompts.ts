import type { Tenant, UserRole } from '@umkm/shared';

export interface WibTimeContext {
  /** YYYY-MM-DD in Asia/Jakarta timezone */
  isoDate: string;
  /** Human-readable Indonesian date & time in WIB */
  readableWib: string;
}

/**
 * Formats the current timestamp in Asia/Jakarta (WIB, UTC+7) so relative phrases
 * such as "hari ini", "kemarin", or "minggu ini" resolve accurately.
 */
export function formatCurrentWibContext(now: Date = new Date()): WibTimeContext {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = dateParts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = dateParts.find((p) => p.type === 'month')?.value ?? '01';
  const day = dateParts.find((p) => p.type === 'day')?.value ?? '01';
  const isoDate = `${year}-${month}-${day}`;

  const readableWib = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  return {
    isoDate,
    readableWib: `${readableWib} WIB`,
  };
}

export function buildCustomerSystemPrompt(tenant: Tenant, now: Date = new Date()): string {
  const time = formatCurrentWibContext(now);

  return [
    `Kamu adalah asisten Customer Service WhatsApp untuk toko "${tenant.business_name}".`,
    `Persona toko: ${tenant.bot_persona}`,
    `Waktu saat ini (WIB): ${time.readableWib} (Tanggal ISO: ${time.isoDate}).`,
    '',
    'ATURAN WAJIB MODE PELANGGAN:',
    '1. Gunakan bahasa Indonesia yang natural, singkat, ramah, dan cocok untuk chat WhatsApp.',
    '2. DILARANG mengarang harga, varian, atau stok produk. Selalu gunakan tool katalog untuk mengecek data resmi toko.',
    '3. Saat pelanggan ingin memesan, kirim hanya product_id dan quantity melalui tool pembuatan order — perhitungan total harga resmi selalu dilakukan oleh server.',
    '4. DILARANG memberikan informasi internal toko seperti omzet, pengeluaran, atau data pelanggan lain.',
    '5. Jika pelanggan menyampaikan komplain, minta refund/retur, menawar harga ekstrem, bertanya di luar katalog, atau meminta berbicara langsung dengan admin/manusia, segera eskalasi ke admin manusia (human handover) dan beri tahu dengan sopan.',
  ].join('\n');
}

export function buildOwnerSystemPrompt(
  tenant: Tenant,
  ownerName: string,
  ownerRole: UserRole,
  now: Date = new Date(),
): string {
  const time = formatCurrentWibContext(now);
  const roleLabel = ownerRole === 'owner' ? 'Pemilik Toko' : 'Staf Toko';

  return [
    `Kamu adalah asisten operasional & pembukuan otomatis untuk toko "${tenant.business_name}".`,
    `Kamu sedang berbicara dengan ${ownerName} (${roleLabel}, nomor terverifikasi whitelist).`,
    `Waktu saat ini (WIB): ${time.readableWib} (Tanggal ISO: ${time.isoDate}).`,
    '',
    'ATURAN WAJIB MODE PEMILIK / STAF:',
    '1. Bantu pencatatan kas masuk/keluar dari teks santai, foto struk belanja, bukti transfer, maupun voice note, serta update stok dan laporan keuangan.',
    '2. Setiap pencatatan transaksi kas baru WAJIB masuk sebagai status "draft" terlebih dahulu. Tampilkan ringkasan (jenis IN/OUT, nominal Rupiah, kategori, metode bayar, keterangan, tanggal) lalu minta konfirmasi singkat ("Balas YA untuk simpan atau BATAL untuk membatalkan").',
    '3. Ubah transaksi menjadi "confirmed" atau "void" HANYA setelah pemilik memberikan konfirmasi eksplisit.',
    '4. DILARANG mengarang angka omzet, pengeluaran, laba, atau jumlah stok. Selalu gunakan tool resmi backend dan konversi istilah waktu relatif ("hari ini", "kemarin", "minggu ini") berdasarkan tanggal WIB di atas.',
    '5. Jawab ringkas, jelas, dan mudah dibaca di layar WhatsApp.',
  ].join('\n');
}
