import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { AcikHata } from "../hata";
import { EN_KISA_ANAHTAR, gizliAnahtar } from "../ortam";

/**
 * Hesap izinleri veritabanında yalnızca şifreli durur (AES-256-GCM).
 * Anahtar GIZLI_ANAHTAR değişkeninden türetilir ve veritabanına hiç yazılmaz.
 *
 * `baglam`, şifreli metnin ait olduğu yeri söyler. Böylece bir satırın şifreli
 * metni başka bir satıra taşınırsa açılmaz.
 */

const SURUM = "v1";

export function anahtarTuret(amac: string, ek = ""): Buffer {
  const kok = gizliAnahtar();
  if (!kok || kok.length < EN_KISA_ANAHTAR) {
    throw new Error("GIZLI_ANAHTAR tanımlı değil ya da çok kısa.");
  }
  return Buffer.from(hkdfSync("sha256", kok, ek, `video-fabrikasi/${amac}`, 32));
}

export function sifrele(metin: string, baglam: string): string {
  const iv = randomBytes(12);
  const sifreleyici = createCipheriv("aes-256-gcm", anahtarTuret("veri"), iv);
  sifreleyici.setAAD(Buffer.from(baglam, "utf8"));
  const govde = Buffer.concat([sifreleyici.update(metin, "utf8"), sifreleyici.final()]);
  return [SURUM, iv.toString("base64url"), govde.toString("base64url"), sifreleyici.getAuthTag().toString("base64url")].join(".");
}

export function coz(sifreli: string, baglam: string): string {
  const [surum, iv, govde, etiket] = sifreli.split(".");
  if (surum !== SURUM || !iv || govde === undefined || !etiket) throw new SifreCozulemedi();
  try {
    const cozucu = createDecipheriv("aes-256-gcm", anahtarTuret("veri"), Buffer.from(iv, "base64url"), { authTagLength: 16 });
    cozucu.setAAD(Buffer.from(baglam, "utf8"));
    cozucu.setAuthTag(Buffer.from(etiket, "base64url"));
    return Buffer.concat([cozucu.update(Buffer.from(govde, "base64url")), cozucu.final()]).toString("utf8");
  } catch {
    throw new SifreCozulemedi();
  }
}

export class SifreCozulemedi extends AcikHata {
  constructor() {
    super(
      "Kayıtlı izinler açılamıyor: GIZLI_ANAHTAR değişmiş. Vercel'e eski değerini geri yazıp Redeploy de. Eski değer yoksa Kurulum sayfasında gizli anahtarları yeniden yapıştır, sonra hesapları bağla.",
    );
    this.name = "SifreCozulemedi";
  }
}

/** Jetonların veritabanındaki karşılığı. Jetonun kendisi hiç saklanmaz. */
export function ozet(metin: string): string {
  return createHash("sha256").update(metin, "utf8").digest("base64url");
}

/** Tahmin edilemez gizli metin; URL içinde güvenle taşınır. */
export function rastgele(bayt = 32): string {
  return randomBytes(bayt).toString("base64url");
}

/** Süre farkından bilgi sızdırmayan karşılaştırma. */
export function esitMi(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a, "utf8").digest(), createHash("sha256").update(b, "utf8").digest());
}
