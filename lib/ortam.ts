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

export type OrtamEksigi = { ad: string; neden: string };

/** Panelin açılabilmesi için eksik olan ayarlar. Boş liste = her şey tamam. */
export function ortamEksikleri(): OrtamEksigi[] {
  const eksik: OrtamEksigi[] = [];
  const sifre = panelSifresi();
  const anahtar = gizliAnahtar();
  if (!sifre) {
    eksik.push({ ad: "PANEL_SIFRESI", neden: "Panele girerken yazacağın şifre." });
  } else if (sifre.length < EN_KISA_SIFRE) {
    eksik.push({ ad: "PANEL_SIFRESI", neden: `Şifre en az ${EN_KISA_SIFRE} karakter olmalı.` });
  }
  if (!anahtar) {
    eksik.push({ ad: "GIZLI_ANAHTAR", neden: "Hesap izinlerini şifreleyen uzun ve rastgele metin." });
  } else if (anahtar.length < EN_KISA_ANAHTAR) {
    eksik.push({ ad: "GIZLI_ANAHTAR", neden: `En az ${EN_KISA_ANAHTAR} karakter olmalı.` });
  }
  if (!veritabaniAdresi()) {
    eksik.push({ ad: "DATABASE_URL", neden: "Neon veritabanı projeye bağlanınca kendiliğinden gelir." });
  }
  return eksik;
}
