const sade = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[^\p{Letter}\p{Number}]/gu, "");

/**
 * Hesabın adına bakıp hangi markaya ait olduğunu tahmin eder: "@kivilcim.tv"
 * hesabı "Kıvılcım" markasına gider. Emin değilse null döner.
 */
export function markaTahmini(hesap: { ad: string; kullaniciAdi: string | null }, markalar: { id: string; ad: string }[]): string | null {
  const adlar = [hesap.ad, hesap.kullaniciAdi ?? ""].map(sade).filter(Boolean);
  const uyan = markalar
    .map((m) => ({ id: m.id, ad: sade(m.ad) }))
    .filter((m) => m.ad.length >= 3 && adlar.some((a) => a.includes(m.ad) || (a.length >= 4 && m.ad.includes(a))))
    // "Atlas" ve "Atlas Çocuk" birlikte uyuyorsa daha uzun olan daha kesindir.
    .sort((a, b) => b.ad.length - a.ad.length);
  return uyan[0]?.id ?? null;
}
