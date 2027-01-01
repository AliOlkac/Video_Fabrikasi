/**
 * Ortam değişkenleri tek yerden okunur. Hiçbiri tarayıcıya gönderilmez.
 *
 * Zorunlu: PANEL_SIFRESI, GIZLI_ANAHTAR
 * Vercel'in kendisi ekler: DATABASE_URL (Neon) ve Blob deposunun değişkenleri
 */

function oku(ad: string): string | null {
  const deger = process.env[ad]?.trim();
  return deger ? deger : null;
}

export function veritabaniAdresi(): string | null {
  return oku("DATABASE_URL") ?? oku("POSTGRES_URL");
}

export function panelSifresi(): string | null {
  return oku("PANEL_SIFRESI");
}

export function gizliAnahtar(): string | null {
  return oku("GIZLI_ANAHTAR");
}

/** Blob deposu bağlıysa Vercel ya bir anahtar ya da depo kimliği (OIDC) ekler. */
export function depoBagli(): boolean {
  return Boolean(oku("BLOB_READ_WRITE_TOKEN") ?? oku("BLOB_STORE_ID"));
}

export function verceldeMi(): boolean {
  return Boolean(oku("VERCEL"));
}

/** Zamanlanmış yayınların Vercel'de çalışması için sistem değişkenleri açık olmalı. */
export function sistemDegiskenleriAcik(): boolean {
  return Boolean(oku("VERCEL_DEPLOYMENT_ID"));
}

export const EN_KISA_ANAHTAR = 32;
export const EN_KISA_SIFRE = 10;

export type OrtamKalemi = "veritabani" | "depo" | "sifre" | "anahtar";

/**
 * Panelin Vercel'de istediği dört şey; değer sorunun kendisidir, null = tamam.
 * Video deposu olmadan da panel açılır, ama Vercel yeni ayarları ancak yeniden
 * yayınlanınca okuduğu için ilk açılışta hepsi bir kerede istenir.
 */
export function ortamDurumu(): Record<OrtamKalemi, string | null> {
  const sifre = panelSifresi();
  const anahtar = gizliAnahtar();
  return {
    veritabani: veritabaniAdresi() ? null : "Neon veritabanı projeye bağlanınca kendiliğinden gelir.",
    depo: depoBagli() ? null : "Blob deposu projeye bağlanınca kendiliğinden gelir.",
    sifre:
      sifre && sifre.length >= EN_KISA_SIFRE ? null : sifre ? `Yazdığın şifre çok kısa. En az ${EN_KISA_SIFRE} karakter olmalı.` : `Panele girerken yazacağın şifre. En az ${EN_KISA_SIFRE} karakter.`,
    anahtar:
      anahtar && anahtar.length >= EN_KISA_ANAHTAR
        ? null
        : anahtar
          ? `Yazdığın anahtar çok kısa. En az ${EN_KISA_ANAHTAR} karakter olmalı.`
          : "Hesaplarının izinlerini şifreler. Bir yere kaydet ve sonra değiştirme.",
  };
}

/** Panelin açılması için gerekenler tamam mı? */
export function ortamHazir(): boolean {
  const d = ortamDurumu();
  return !d.veritabani && !d.sifre && !d.anahtar;
}
