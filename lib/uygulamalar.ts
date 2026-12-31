import { eq } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";
import { coz, sifrele } from "./guvenlik/sifreleme";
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
  const { jeton: _gizli, jetonBitis: _bitis, ...secenekler } = u.secenekler;
  return { istemciKimligi: u.istemciKimligi, istemciSirri: coz(u.istemciSirri, sirBaglami(platform)), secenekler };
}

export async function uygulamaGerekli(platform: UygulamaPlatformu): Promise<Uygulama> {
  const u = await uygulamaOku(platform);
  if (!u) throw new IsKurali(`${UYGULAMA_ADI[platform]} kurulumu henüz yapılmamış. Panelde Hesaplar > Kurulum bölümünden tamamla.`);
  return u;
}

export type UygulamaDurumu = {
  platform: UygulamaPlatformu;
  kurulu: boolean;
  istemciKimligi: string;
  secenekler: Record<string, unknown>;
  jetonVar: boolean;
  /** Süreli Meta jetonunun bitişi; süresizse null */
  jetonBitis: Date | null;
};

/** Panelde gösterilen durum. Gizli değerler hiçbir zaman buradan çıkmaz. */
export async function uygulamaDurumlari(): Promise<Record<UygulamaPlatformu, UygulamaDurumu>> {
  const db = await veritabani();
  const satirlar = await db.select().from(sema.uygulamalar);
  return Object.fromEntries(
    UYGULAMA_PLATFORMLARI.map((platform) => {
      const u = satirlar.find((s) => s.platform === platform);
      const { jeton, jetonBitis, ...secenekler } = u?.secenekler ?? {};
      return [
        platform,
        {
          platform,
          kurulu: Boolean(u),
          istemciKimligi: u?.istemciKimligi ?? "",
          secenekler,
          jetonVar: Boolean(jeton),
          jetonBitis: typeof jetonBitis === "string" ? new Date(jetonBitis) : null,
        },
      ];
    }),
  ) as Record<UygulamaPlatformu, UygulamaDurumu>;
}

export async function uygulamaKaydet(platform: UygulamaPlatformu, y: { istemciKimligi: string; istemciSirri?: string; secenekler?: Record<string, unknown> }): Promise<void> {
  const db = await veritabani();
  const kimlik = y.istemciKimligi.trim();
  const sir = y.istemciSirri?.trim();
  if (!kimlik) throw new IsKurali("Uygulama kimliği boş bırakılamaz.");
  const [eski] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, platform)).limit(1);
  if (!sir && !eski) throw new IsKurali("Gizli anahtar boş bırakılamaz.");
  const istemciSirri = sir ? sifrele(sir, sirBaglami(platform)) : eski!.istemciSirri;
  // Uygulama değiştiyse eski jeton yeni uygulamada geçmez.
  const { jeton, jetonBitis } = eski?.istemciKimligi === kimlik ? eski.secenekler : {};
  const secenekler = { ...y.secenekler, ...(jeton ? { jeton, jetonBitis } : {}) };
  await db
    .insert(sema.uygulamalar)
    .values({ platform, istemciKimligi: kimlik, istemciSirri, secenekler })
    .onConflictDoUpdate({
      target: sema.uygulamalar.platform,
      set: { istemciKimligi: kimlik, istemciSirri, secenekler, guncellendi: new Date() },
    });
}

export async function uygulamaSil(platform: UygulamaPlatformu): Promise<void> {
  const db = await veritabani();
  await db.delete(sema.uygulamalar).where(eq(sema.uygulamalar.platform, platform));
}

/** Meta jetonu: bütün sayfa ve Instagram hesaplarının ortak anahtarı. */
export async function metaJetonuOku(): Promise<string | null> {
  const db = await veritabani();
  const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, "meta")).limit(1);
  const jeton = u?.secenekler.jeton;
  return typeof jeton === "string" ? coz(jeton, META_JETON_BAGLAMI) : null;
}

export async function metaJetonuYaz(jeton: string, bitis: Date | null): Promise<void> {
  const db = await veritabani();
  const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, "meta")).limit(1);
  if (!u) throw new IsKurali("Önce Meta uygulamasının kimliğini ve gizli anahtarını kaydet.");
  await db
    .update(sema.uygulamalar)
    .set({
      secenekler: { ...u.secenekler, jeton: sifrele(jeton, META_JETON_BAGLAMI), jetonBitis: bitis?.toISOString() ?? null },
      guncellendi: new Date(),
    })
    .where(eq(sema.uygulamalar.platform, "meta"));
}
