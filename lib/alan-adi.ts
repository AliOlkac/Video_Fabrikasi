/** Ülke uzantısından önce gelen ortak ekler: ornek.com.tr adresinde sahip olunan kısım ornek.com.tr'dir. */
const ARA_EKLER = new Set(["com", "net", "org", "gen", "web", "info", "biz", "tv", "av", "dr", "bel", "pol", "k12", "edu", "gov", "co", "ac", "name", "tel"]);

/**
 * Google'ın "authorized domain" dediği, tek başına sahip olunan alan adı.
 * `panel.vercel.app` olduğu gibi kalır; vercel.app ortak bir addır.
 */
export function anaAlanAdi(adres: string): string {
  const sunucu = new URL(adres).hostname;
  if (sunucu.endsWith(".vercel.app")) return sunucu;
  const p = sunucu.split(".");
  if (p.length <= 2) return sunucu;
  const ulke = p.at(-1)!.length === 2 && ARA_EKLER.has(p.at(-2)!);
  return p.slice(ulke ? -3 : -2).join(".");
}
