import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { sema, veritabani } from "../db/baglanti";
import type { McpJeton } from "../db/sema";
import { anahtarTuret, ozet, rastgele } from "../guvenlik/sifreleme";
import { IsKurali } from "../hata";
import { yeniKimlik } from "../kimlik";
import { olayYaz } from "../olay";

/**
 * Claude'un panele giriş anahtarları. Veritabanında yalnızca özetleri durur;
 * tablo ele geçse bile anahtarın kendisi bulunamaz.
 *
 * "oauth": Claude'un "Bağlan" düğmesiyle kurduğu bağlantı. Erişim jetonu bir
 * saatte dolar, Claude onu yenileme jetonuyla kendisi tazeler.
 * "anahtar": Ayar ekranından üretilen, elle yapıştırılan süresiz anahtar.
 */

export const KAPSAM = "panel";
export const ERISIM_SURESI_SN = 60 * 60;
const YENILEME_SURESI_MS = 90 * 86_400_000;
/** Aynı anda iki yerden yenilemeye kalkan Claude bu süre içinde aynı yanıtı alır. */
const HOSGORU_MS = 2 * 60_000;
/** Yenilenen erişim jetonu, yoldaki istekler bitsin diye biraz daha geçer. */
const ESKI_ERISIM_MS = 10 * 60_000;

const t = sema.mcpJetonlar;

export type JetonSahibi = { id: string; istemciId: string; ad: string; kapsamlar: string[]; bitis: Date | null };
export type JetonCifti = { erisim: string; yenileme: string; kapsam: string };

const sureler = () => ({ erisimBitis: new Date(Date.now() + ERISIM_SURESI_SN * 1000), yenilemeBitis: new Date(Date.now() + YENILEME_SURESI_MS) });

/** Yeni bağlantı kurar. Yalnızca yönetici izin verdikten sonra çağrılır. */
export async function jetonVer(y: { istemciId: string; istemciAdi: string; kapsam: string; kaynak: string }): Promise<JetonCifti & { id: string }> {
  const cift = { erisim: `vfe_${rastgele()}`, yenileme: `vfy_${rastgele()}`, kapsam: y.kapsam };
  const id = yeniKimlik("jtn");
  const db = await veritabani();
  await db.insert(t).values({ id, tur: "oauth", ...y, erisimOzet: ozet(cift.erisim), yenilemeOzet: ozet(cift.yenileme), ...sureler() });
  await olayYaz({ kim: "yonetici", tur: "claude_baglandi", metin: `${y.istemciAdi} panele bağlandı.` });
  return { id, ...cift };
}

/** Süresiz anahtar. Kendisi yalnızca bir kez, üretildiği anda gösterilir. */
export async function anahtarUret(ad: string): Promise<{ id: string; anahtar: string }> {
  const temiz = ad.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!temiz) throw new IsKurali("Anahtara bir ad ver; hangisinin nerede kullanıldığını böyle ayırt edersin.");
  if ((await claudeBaglantilari()).filter((b) => b.tur === "anahtar").length >= 20) throw new IsKurali("En fazla 20 anahtar olabilir. Kullanmadıklarını sil.");
  const anahtar = `vfa_${rastgele()}`;
  const id = yeniKimlik("jtn");
  const db = await veritabani();
  await db.insert(t).values({ id, tur: "anahtar", istemciId: "anahtar", istemciAdi: temiz, erisimOzet: ozet(anahtar), kapsam: KAPSAM, kaynak: "*" });
  await olayYaz({ kim: "yonetici", tur: "claude_baglandi", metin: `Yeni erişim anahtarı üretildi: ${temiz}` });
  return { id, anahtar };
}

/**
 * Gelen anahtarın sahibini bulur; geçersizse null. `kaynak`, isteğin geldiği MCP
 * adresidir: başka bir adres için verilmiş OAuth jetonu burada geçmez.
 */
export async function jetonCoz(jeton: string, kaynak: string): Promise<JetonSahibi | null> {
  if (!/^vf[ae]_[\w-]{43}$/.test(jeton)) return null;
  const db = await veritabani();
  const simdi = new Date();
  const gelen = ozet(jeton);
  const [j] = await db
    .select()
    .from(t)
    .where(and(isNull(t.iptal), or(and(eq(t.erisimOzet, gelen), or(isNull(t.erisimBitis), gt(t.erisimBitis, simdi))), and(eq(t.oncekiErisimOzet, gelen), gt(t.oncekiErisimBitis, simdi)))))
    .limit(1);
  if (!j || (j.tur === "oauth" && j.kaynak !== kaynak)) return null;
  // Her istekte yazmamak için dakikada bir; yenilemeden sonraki ilk kullanım ise mutlaka yazılır.
  const guncel = j.erisimOzet === gelen;
  if (guncel && (!j.sonKullanim || j.sonKullanim.getTime() < simdi.getTime() - 60_000 || (j.yenilendi && j.sonKullanim < j.yenilendi))) {
    await db.update(t).set({ sonKullanim: simdi }).where(eq(t.id, j.id));
  }
  return { id: j.id, istemciId: j.istemciId, ad: j.istemciAdi, kapsamlar: j.kapsam.split(" "), bitis: j.erisimBitis };
}

/**
 * Yenileme jetonunu yenisiyle değiştirir.
 *
 * Yeni çift, eski jetondan gizli anahtarla türetilir. Yanıt yolda kaybolduysa
 * Claude aynı jetonla yeniden gelir ve aynı çifti alır; bağlantı kopmaz. Yeni
 * çift kullanılmaya başlandıktan sonra eski jeton yeniden gelirse kopyalanmış
 * demektir: bağlantının tamamı kapatılır.
 */
export async function jetonYenile(yenileme: string, istemciId: string): Promise<JetonCifti | null> {
  if (!/^vfy_[\w-]{43}$/.test(yenileme)) return null;
  const db = await veritabani();
  const simdi = new Date();
  const gelen = ozet(yenileme);
  const turet = (amac: string) => createHmac("sha256", anahtarTuret("mcp-jeton")).update(`${amac}:${yenileme}`).digest("base64url");
  const yeni = { erisim: `vfe_${turet("erisim")}`, yenileme: `vfy_${turet("yenileme")}` };

  const [cevrilen] = await db
    .update(t)
    .set({
      erisimOzet: ozet(yeni.erisim),
      yenilemeOzet: ozet(yeni.yenileme),
      oncekiErisimOzet: sql`${t.erisimOzet}`,
      oncekiErisimBitis: sql`least(${t.erisimBitis}, ${new Date(simdi.getTime() + ESKI_ERISIM_MS)}::timestamptz)`,
      oncekiYenilemeOzet: gelen,
      yenilendi: simdi,
      ...sureler(),
    })
    .where(and(eq(t.yenilemeOzet, gelen), eq(t.istemciId, istemciId), isNull(t.iptal), gt(t.yenilemeBitis, simdi)))
    .returning({ kapsam: t.kapsam });
  if (cevrilen) return { ...yeni, kapsam: cevrilen.kapsam };

  const [eski] = await db
    .select()
    .from(t)
    .where(and(eq(t.oncekiYenilemeOzet, gelen), eq(t.istemciId, istemciId), isNull(t.iptal)))
    .limit(1);
  if (!eski?.yenilendi) return null;
  const kullanildi = eski.sonKullanim !== null && eski.sonKullanim >= eski.yenilendi;
  if (kullanildi && eski.yenilendi.getTime() < simdi.getTime() - HOSGORU_MS) {
    await baglantiyiKes(eski.id, "Güvenlik için kapatıldı: eski bir anahtar yeniden kullanılmak istendi");
    return null;
  }
  await db
    .update(t)
    .set(sureler())
    .where(and(eq(t.id, eski.id), eq(t.oncekiYenilemeOzet, gelen)));
  return { ...yeni, kapsam: eski.kapsam };
}

/** Bağlantıyı kapatır; Claude bir sonraki istekte dışarıda kalır. */
export async function baglantiyiKes(id: string, neden = "Bağlantı kesildi"): Promise<void> {
  const db = await veritabani();
  const [j] = await db
    .update(t)
    .set({ iptal: new Date() })
    .where(and(eq(t.id, id), isNull(t.iptal)))
    .returning({ ad: t.istemciAdi });
  if (j) await olayYaz({ kim: "sistem", tur: "claude_ayrildi", metin: `${neden}: ${j.ad}` });
}

export type ClaudeBaglantisi = Pick<McpJeton, "id" | "tur" | "istemciAdi" | "olusturuldu" | "sonKullanim">;

/** Şu anda panele girebilen bağlantılar; en son kullanılan önce. */
export async function claudeBaglantilari(): Promise<ClaudeBaglantisi[]> {
  const db = await veritabani();
  const satirlar = await db
    .select({ id: t.id, tur: t.tur, istemciAdi: t.istemciAdi, olusturuldu: t.olusturuldu, sonKullanim: t.sonKullanim })
    .from(t)
    .where(and(isNull(t.iptal), or(eq(t.tur, "anahtar"), gt(t.yenilemeBitis, new Date()))))
    .orderBy(desc(t.olusturuldu))
    .limit(100);
  const an = (b: ClaudeBaglantisi) => (b.sonKullanim ?? b.olusturuldu).getTime();
  return satirlar.sort((a, b) => an(b) - an(a));
}
