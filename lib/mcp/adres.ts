/** Claude'un bağlandığı adresler. Hepsi isteğin geldiği alan adına göre kurulur. */

/** İsteğin dışarıdan görünen kökü: https://panel.example.com */
export function istekKoku(istek: Request): string {
  const b = istek.headers;
  const sunucu = b.get("x-forwarded-host")?.split(",")[0]?.trim() ?? b.get("host");
  if (!sunucu) return new URL(istek.url).origin;
  const yerel = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(sunucu);
  return `${b.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (yerel ? "http" : "https")}://${sunucu}`;
}

export function mcpAdresi(koken: string): string {
  return `${koken}/mcp`;
}

/** Aynı adresin farklı yazılışlarını (büyük harf, sondaki eğik çizgi, standart kapı) tek biçime getirir. */
export function kanonikKaynak(deger: string): string | null {
  try {
    const u = new URL(deger);
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/**
 * Tarayıcıdan gelen istekte `Origin` bulunur; yabancı bir sitenin sayfası araya
 * girmesin diye yalnızca tanınan yerler kabul edilir. Claude'un sunucuları bu
 * başlığı göndermez, asıl kapı her durumda erişim jetonudur.
 */
export function kaynakSiteUygunMu(origin: string | null, koken: string): boolean {
  if (!origin || origin === koken) return true;
  try {
    const { hostname } = new URL(origin);
    return /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(hostname) || ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}
