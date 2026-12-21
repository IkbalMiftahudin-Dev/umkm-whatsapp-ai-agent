/**
 * Exports an array of flat objects to a downloadable UTF-8 CSV file (Excel-friendly BOM).
 */
export function downloadCsv(
  filename: string,
  headers: Array<{ key: string; label: string }>,
  rows: Array<Record<string, unknown>>,
): void {
  const escapeCell = (value: unknown): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map((h) => escapeCell(h.label)).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h.key])).join(',')),
  ];

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export interface ParsedProductCsvRow {
  sku?: string;
  name: string;
  category?: string;
  price_idr: number;
  stock: number;
  description?: string;
}

/**
 * Parses a simple comma/semicolon CSV for product catalog import.
 * Expected header columns: sku,name,category,price_idr,stock,description
 */
export function parseProductsCsv(csvText: string): ParsedProductCsvRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV harus berisi minimal 1 baris header dan 1 baris data produk.');
  }

  const delimiter = (lines[0] ?? '').includes(';') ? ';' : ',';
  const headers = (lines[0] ?? '').split(delimiter).map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  if (idx('name') === -1 || idx('price_idr') === -1) {
    throw new Error('Header CSV wajib memuat kolom "name" dan "price_idr".');
  }

  const results: ParsedProductCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = (lines[i] ?? '').split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    const name = cols[idx('name')] ?? '';
    const priceRaw = Number((cols[idx('price_idr')] ?? '').replace(/[^\d]/g, ''));
    const stockRaw = idx('stock') !== -1 ? Number((cols[idx('stock')] ?? '0').replace(/[^\d]/g, '')) : 0;

    if (!name || !Number.isInteger(priceRaw) || priceRaw < 0) {
      continue;
    }

    results.push({
      sku: idx('sku') !== -1 ? cols[idx('sku')] || undefined : undefined,
      name,
      category: idx('category') !== -1 ? cols[idx('category')] || undefined : undefined,
      price_idr: priceRaw,
      stock: Number.isInteger(stockRaw) && stockRaw >= 0 ? stockRaw : 0,
      description: idx('description') !== -1 ? cols[idx('description')] || undefined : undefined,
    });
  }

  if (results.length === 0) {
    throw new Error('Tidak ada baris produk valid yang bisa diimpor dari CSV.');
  }

  return results;
}
