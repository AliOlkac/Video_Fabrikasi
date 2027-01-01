/**
 * Dosya boyutları. Vercel'in ve platformların sınırı ondalık birimle sayılır
 * (1 GB = 1.000.000.000 bayt): küçük olanı esas almak sınırı kazara aştırmaz.
 */
export const MB = 1_000_000;
export const GB = 1000 * MB;

export const EN_BUYUK_VIDEO = GB;

/** Okunur boyut: 340 MB, 1,5 GB */
export function boyutMetni(bayt: number): string {
  if (bayt >= 999.5 * MB) return `${(bayt / GB).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} GB`;
  return `${Math.max(bayt > 0 ? 1 : 0, Math.round(bayt / MB)).toLocaleString("tr-TR")} MB`;
}
