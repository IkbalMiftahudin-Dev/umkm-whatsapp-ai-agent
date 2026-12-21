/**
 * Formats a whole IDR amount (PostgreSQL BIGINT / integer) into Indonesian Rupiah display format
 * without decimals (e.g. 18000n -> "Rp 18.000", -5000 -> "-Rp 5.000").
 */
export function formatRupiah(amount: bigint | number): string {
  if (typeof amount === 'number' && !Number.isInteger(amount)) {
    throw new Error(`Nominal Rupiah harus berupa bilangan bulat tanpa desimal, diterima: ${amount}`);
  }

  const value = typeof amount === 'bigint' ? amount : BigInt(amount);
  const isNegative = value < 0n;
  const absStr = (isNegative ? -value : value).toString();
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${isNegative ? '-' : ''}Rp ${formatted}`;
}
