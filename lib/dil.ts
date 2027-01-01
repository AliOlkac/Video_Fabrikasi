/** "en-US", "English", "İngilizce" gibi yazışları YouTube'un beklediği iki ya da üç harfli koda çevirir. */

const ADLAR = [
  "tr",
  "en",
  "de",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "ru",
  "uk",
  "ar",
  "fa",
  "az",
  "kk",
  "uz",
  "ku",
  "el",
  "bg",
  "ro",
  "pl",
  "sv",
  "no",
  "da",
  "fi",
  "ja",
  "ko",
  "zh",
  "hi",
  "id",
  "he",
] as const;

const sade = (s: string) => s.trim().toLocaleLowerCase("tr").replaceAll("ı", "i");

const adlariyla = new Map(ADLAR.flatMap((kod) => ["tr", "en", kod].map((dil) => [sade(new Intl.DisplayNames([dil], { type: "language" }).of(kod)!), kod] as const)));
const bilinen = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** Dil anlaşılmadıysa null */
export function dilKodu(deger: string): string | null {
  const ad = adlariyla.get(sade(deger));
  if (ad) return ad;
  const kod = /^([a-z]{2,3})(?:[-_][a-z0-9]{2,8})*$/i.exec(deger.trim())?.[1]?.toLowerCase();
  return kod && bilinen.of(kod) ? kod : null;
}
