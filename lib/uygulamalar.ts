import { eq } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";
import { coz, SifreCozulemedi, sifrele } from "./guvenlik/sifreleme";
import { IsKurali } from "./hata";
import type { Uygulama } from "./platformlar/ortak";
import { UYGULAMA_ADI, UYGULAMA_PLATFORMLARI, type UygulamaPlatformu } from "./platformlar/tipler";

/**
 * Google, TikTok ve Meta'da açılan geliştirici uygulamalarının bilgileri.
 * Panelden girilir, gizli olanlar veritabanında şifreli durur.
 */

const sirBaglami = (p: UygulamaPlatformu) => `uygulama:${p}:sir`;
const META_JETON_BAGLAMI = "uygulama:meta:jeton";

export async function uygulamaOku(platform: UygulamaPlatformu): Promise<Uygulama | null> {
  const db = await veritabani();
  const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, platform)).limit(1);
  if (!u) return null;
  const { jeton: _gizli, jetonBitis: _bitis, jetonEksik: _eksik, ...secenekler } = u.secenekler;
  return { istemciKimligi: u.istemciKimligi, istemciSirri: coz(u.istemciSirri, sirBaglami(platform)), secenekler };
}

export async function uygulamaGerekli(platform: UygulamaPlatformu): Promise<Uygulama> {
  const u = await uygulamaOku(platform);
  if (!u) throw new IsKurali(`${UYGULAMA_ADI[platform]} kurulumu henüz yapılmamış. Panelde Hesaplar > Kurulum bölümünden tamamla.`);
  return u;
}

export type UygulamaDurumu = {
  platform: UygulamaPlatformu;
  /** Bilgiler kayıtlı ve kullanılabilir */
  kurulu: boolean;
  /** Bilgiler kayıtlı ama GIZLI_ANAHTAR değiştiği için açılamıyor; yeniden yazılmalı */
  okunamiyor: boolean;
  istemciKimligi: string;
  secenekler: Record<string, unknown>;
  jetonVar: boolean;
  /** Süreli Meta jetonunun bitişi; süresizse null */
  jetonBitis: Date | null;
  /** Meta jetonunda bulunmayan yayın izinleri */
  jetonEksik: string[];
};

function acilirMi(sifreli: unknown, baglam: string): boolean {
  if (typeof sifreli !== "string") return false;
  try {
    coz(sifreli, baglam);
    return true;
  } catch (hata) {
    if (hata instanceof SifreCozulemedi) return false;
    throw hata;
  }
}

/** Panelde gösterilen durum. Gizli değerler hiçbir zaman buradan çıkmaz. */
export async function uygulamaDurumlari(): Promise<Record<UygulamaPlatformu, UygulamaDurumu>> {
  const db = await veritabani();
  const satirlar = await db.select().from(sema.uygulamalar);
  return Object.fromEntries(
    UYGULAMA_PLATFORMLARI.map((platform) => {
      const u = satirlar.find((s) => s.platform === platform);
      const { jeton, jetonBitis, jetonEksik, ...secenekler } = u?.secenekler ?? {};
      const kurulu = acilirMi(u?.istemciSirri, sirBaglami(platform));
      const jetonAcilir = acilirMi(jeton, META_JETON_BAGLAMI);
      return [
        platform,
        {
          platform,
          kurulu,
          okunamiyor: Boolean(u && !kurulu) || Boolean(jeton && !jetonAcilir),
          istemciKimligi: u?.istemciKimligi ?? "",
          secenekler,
          jetonVar: kurulu && jetonAcilir,
          jetonBitis: typeof jetonBitis === "string" ? new Date(jetonBitis) : null,
          jetonEksik: Array.isArray(jetonEksik) ? jetonEksik.map(String) : [],
        },
      ];
    }),
  ) as Record<UygulamaPlatformu, UygulamaDurumu>;
}

/** `uygulamaDegisti`: başka bir uygulamaya geçildi; eskisinden alınmış hesap izinleri artık geçmez. */
export async function uygulamaKaydet(platform: UygulamaPlatformu, y: { istemciKimligi: string; istemciSirri?: string; secenekler?: Record<string, unknown> }): Promise<{ uygulamaDegisti: boolean }> {
  const db = await veritabani();
  const kimlik = y.istemciKimligi.trim();
  const sir = y.istemciSirri?.trim();
  if (!kimlik) throw new IsKurali("Uygulama kimliği boş bırakılamaz.");
  const [eski] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, platform)).limit(1);
  if (!sir && !eski) throw new IsKurali("Gizli anahtar boş bırakılamaz.");
  if (!sir && !acilirMi(eski!.istemciSirri, sirBaglami(platform))) {
    throw new IsKurali("GIZLI_ANAHTAR değiştiği için kayıtlı gizli anahtar açılamıyor. Gizli anahtarı yeniden yapıştır.");
  }
  const istemciSirri = sir ? sifrele(sir, sirBaglami(platform)) : eski!.istemciSirri;
  // Uygulama değiştiyse eski jeton yeni uygulamada geçmez; açılamayan jetonu saklamanın da yararı yok.
  const { jeton, jetonBitis, jetonEksik } = eski?.istemciKimligi === kimlik ? eski.secenekler : {};
  const secenekler = { ...y.secenekler, ...(acilirMi(jeton, META_JETON_BAGLAMI) ? { jeton, jetonBitis, jetonEksik } : {}) };
  await db
    .insert(sema.uygulamalar)
    .values({ platform, istemciKimligi: kimlik, istemciSirri, secenekler })
    .onConflictDoUpdate({
      target: sema.uygulamalar.platform,
      set: { istemciKimligi: kimlik, istemciSirri, secenekler, guncellendi: new Date() },
    });
  return { uygulamaDegisti: Boolean(eski && eski.istemciKimligi !== kimlik) };
}

/** Meta jetonu: bütün sayfa ve Instagram hesaplarının ortak anahtarı. */
export async function metaJetonuOku(): Promise<string | null> {
  const db = await veritabani();
  const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, "meta")).limit(1);
  const jeton = u?.secenekler.jeton;
  return typeof jeton === "string" ? coz(jeton, META_JETON_BAGLAMI) : null;
}

export async function metaJetonuYaz(jeton: string, bitis: Date | null, eksik: string[]): Promise<void> {
  const db = await veritabani();
  const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, "meta")).limit(1);
  if (!u) throw new IsKurali("Önce Meta uygulamasının kimliğini ve gizli anahtarını kaydet.");
  await db
    .update(sema.uygulamalar)
    .set({
      secenekler: { ...u.secenekler, jeton: sifrele(jeton, META_JETON_BAGLAMI), jetonBitis: bitis?.toISOString() ?? null, jetonEksik: eksik },
      guncellendi: new Date(),
    })
    .where(eq(sema.uygulamalar.platform, "meta"));
}
