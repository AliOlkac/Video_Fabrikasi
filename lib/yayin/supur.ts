import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { ayarOku, ayarYaz } from "../ayarlar";
import { sema, veritabani } from "../db/baglanti";
import type { Hesap } from "../db/sema";
import { eskiSayaclariTemizle, izinVarMi } from "../guvenlik/sayac";
import { gosterilecekHata, hataMetni } from "../hata";
import { hesapJetonu, metaJetonunuTazele, yenidenBaglaIsaretle } from "../hesaplar";
import { olayYaz } from "../olay";
import { YAYIN } from "../platformlar/kayit";
import { PlatformHatasi } from "../platformlar/ortak";
import { UYGULAMA_ADI, uygulamasi } from "../platformlar/tipler";
import { uygulamaOku } from "../uygulamalar";
import { bekleyenYuklemeleriTamamla, yayinlananlariTemizle } from "../videolar";
import { KURMA_UFKU_MS, yayiniBaslat } from "./baslat";
import { hedefiKontrolEt } from "./motor";

/**
 * Kontrol turu. Günde bir kez kendiliğinden, ayrıca panel ya da Claude
 * kullanılırken en çok beş dakikada bir çalışır. Yarım kalan ne varsa toplar;
 * üst üste çalışması zararsızdır.
 */

const p = sema.paylasimlar;
const h = sema.hedefler;
const TUR_SURESI_MS = 240_000;
const GUN_MS = 86_400_000;

async function dorderDorder<T>(liste: T[], son: number, is: (x: T) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < liste.length && Date.now() < son; i += 4) await Promise.all(liste.slice(i, i + 4).map(is));
}

export async function supur(s: { gunluk?: boolean } = {}): Promise<boolean> {
  if (!(await izinVarMi(s.gunluk ? "supur:gunluk" : "supur", 1, s.gunluk ? 60 : 300))) return false;
  const son = Date.now() + TUR_SURESI_MS;
  const isler: [string, () => Promise<unknown>][] = [
    ["geciken paylaşımlar", gecikenleriOnayaDusur],
    ["zamanlayıcılar", zamanlayicilariKur],
    ["takılan yayınlar", takilanlariKurtar],
    ["yüklemeler", () => bekleyenYuklemeleriTamamla({ kim: "sistem" })],
    ["yayın kontrolü", () => yayinlariKontrolEt(son)],
    ["hesap kontrolü", () => hesaplariKontrolEt(son)],
    ["istatistikler", () => istatistikleriTazele(son)],
    ["temizlik", temizle],
  ];
  for (const [ad, is] of isler) {
    if (Date.now() > son) break;
    // Bir iş takılırsa diğerleri yine de yapılır.
    await is().catch((hata) => console.error(`Kontrol turu (${ad}):`, hataMetni(hata)));
  }
  await ayarYaz("sonTur", new Date().toISOString());
  return true;
}

/** Saatinde çıkamamış paylaşım habersiz yayınlanmaz; yöneticiye yeniden sorulur. */
async function gecikenleriOnayaDusur(): Promise<void> {
  const db = await veritabani();
  const dusen = await db
    .update(p)
    .set({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, surum: sql`${p.surum} + 1`, guncellendi: new Date() })
    .where(
      and(
        eq(p.durum, "onaylandi"),
        sql`coalesce(${p.zaman}, ${p.onaylandi}) < now() - interval '6 hours'`,
        sql`exists (select 1 from hedefler h where h.paylasim_id = ${p.id} and h.durum = 'bekliyor' and h.basladi is null)`,
        sql`not exists (select 1 from hedefler h where h.paylasim_id = ${p.id} and (h.durum = 'yayinlaniyor' or (h.durum = 'bekliyor' and h.basladi is not null)))`,
      ),
    )
    .returning({ id: p.id, ad: p.ad });
  for (const d of dusen) {
    await olayYaz({ kim: "sistem", tur: "saati_gecti", metin: `Saatinde yayınlanamadı, yeniden onayına düştü: ${d.ad}`, paylasimId: d.id });
  }
}

const YURUYEN = sql`exists (select 1 from hedefler h where h.paylasim_id = ${p.id} and h.durum in ('bekliyor', 'yayinlaniyor'))`;

/** Sırası yaklaşan paylaşımların zamanlayıcısını kurar. */
async function zamanlayicilariKur(): Promise<void> {
  const db = await veritabani();
  const kurulacak = await db
    .select({ id: p.id, surum: p.surum, zaman: p.zaman })
    .from(p)
    .where(and(eq(p.durum, "onaylandi"), or(isNull(p.kurulanSurum), sql`${p.kurulanSurum} <> ${p.surum}`), or(isNull(p.zaman), lte(p.zaman, new Date(Date.now() + KURMA_UFKU_MS))), YURUYEN))
    .orderBy(asc(p.zaman))
    .limit(50);
  for (const x of kurulacak) await yayiniBaslat(x);
}

/** Zamanı gelip on dakikadır kimsenin ilgilenmediği yayınları yeniden başlatır. */
async function takilanlariKurtar(): Promise<void> {
  const db = await veritabani();
  const vakit = sql`coalesce(${p.zaman}, ${p.onaylandi})`;
  const takilan = await db
    .selectDistinct({ id: p.id, surum: p.surum, zaman: p.zaman })
    .from(p)
    .innerJoin(h, eq(h.paylasimId, p.id))
    .where(
      and(
        eq(p.durum, "onaylandi"),
        inArray(h.durum, ["bekliyor", "yayinlaniyor"]),
        sql`greatest(${vakit}, coalesce(${h.sonraki}, ${vakit}), coalesce(${h.kilitBitis}, ${vakit})) < now() - interval '10 minutes'`,
      ),
    )
    .limit(20);
  const anahtar = `k${Math.floor(Date.now() / 600_000)}`;
  for (const x of takilan) await yayiniBaslat(x, anahtar);
}

/** "Yayınlandı" denilen videolar gerçekten göründü mü, TikTok taslağı paylaşıldı mı? */
async function yayinlariKontrolEt(son: number): Promise<void> {
  const db = await veritabani();
  const sirada = await db
    .select({ id: h.id })
    .from(h)
    .where(and(inArray(h.durum, ["yayinda", "gelen_kutusunda"]), lte(h.sonraki, new Date())))
    .orderBy(asc(h.sonraki))
    .limit(16);
  await dorderDorder(sirada, son, (x) => hedefiKontrolEt(x.id));
}

/** Son 30 günün izlenme sayıları altı saatte bir tazelenir. */
export async function istatistikleriTazele(son: number, s: { sinir?: number; eskiSaat?: number } = {}): Promise<void> {
  const db = await veritabani();
  const sirada = await db
    .select({ id: h.id })
    .from(h)
    .innerJoin(sema.hesaplar, eq(sema.hesaplar.id, h.hesapId))
    .where(
      and(
        eq(h.durum, "yayinda"),
        isNotNull(h.hariciKimlik),
        eq(sema.hesaplar.baglantiTuru, "api"),
        eq(sema.hesaplar.durum, "bagli"),
        sql`${h.bitti} > now() - interval '30 days'`,
        or(isNull(h.istatistikZamani), lt(h.istatistikZamani, new Date(Date.now() - (s.eskiSaat ?? 6) * 3_600_000))),
      ),
    )
    .orderBy(sql`${h.istatistikZamani} asc nulls first`)
    .limit(s.sinir ?? 20);
  await dorderDorder(sirada, son, (x) => hedefiKontrolEt(x.id));
}

/** Hesapların izni hâlâ geçerli mi? Adı ve resmi de tazelenir. */
async function hesaplariKontrolEt(son: number): Promise<void> {
  if (await izinVarMi("meta-jeton", 1, GUN_MS / 2000)) await metaJetonunuTazele();
  const db = await veritabani();
  const sirada = await db
    .select()
    .from(sema.hesaplar)
    .where(and(eq(sema.hesaplar.baglantiTuru, "api"), eq(sema.hesaplar.durum, "bagli"), or(isNull(sema.hesaplar.sonKontrol), lt(sema.hesaplar.sonKontrol, new Date(Date.now() - 20 * 3_600_000)))))
    .orderBy(sql`${sema.hesaplar.sonKontrol} asc nulls first`)
    .limit(12);
  await dorderDorder(sirada, son, hesabiKontrolEt);
}

/** Hesabın izni hâlâ geçerli mi diye platforma sorar; adını ve resmini de tazeler. */
export async function hesabiKontrolEt(hesap: Hesap): Promise<{ tamam: true } | { tamam: false; neden: string }> {
  const db = await veritabani();
  try {
    const uygulama = await uygulamaOku(uygulamasi(hesap.platform));
    if (!uygulama) return { tamam: false, neden: `${UYGULAMA_ADI[uygulamasi(hesap.platform)]} kurulumu silinmiş. Kurulum sayfasından yeniden tamamla.` };
    const jeton = await hesapJetonu(hesap, uygulama);
    const b = await YAYIN[hesap.platform].hesapBilgisi({ jeton, hesap, uygulama });
    await db.update(sema.hesaplar).set({ ad: b.ad, kullaniciAdi: b.kullaniciAdi, resimUrl: b.resimUrl, sonKontrol: new Date(), guncellendi: new Date() }).where(eq(sema.hesaplar.id, hesap.id));
    return { tamam: true };
  } catch (hata) {
    if (hata instanceof PlatformHatasi && hata.yenidenBagla) await yenidenBaglaIsaretle(hesap, hata.message);
    else console.error("Hesap kontrol edilemedi:", hesap.id, hataMetni(hata));
    // Geçici sorunda hesap "bağlı" kalır, bir sonraki gün yeniden bakılır.
    await db.update(sema.hesaplar).set({ sonKontrol: new Date() }).where(eq(sema.hesaplar.id, hesap.id));
    return { tamam: false, neden: gosterilecekHata(hata).mesaj };
  }
}

async function temizle(): Promise<void> {
  if (!(await izinVarMi("temizlik", 1, GUN_MS / 2000))) return;
  const db = await veritabani();
  const gunOnce = (gun: number) => new Date(Date.now() - gun * GUN_MS);
  const gun = await ayarOku("temizlikGunu");
  if (gun !== null) await yayinlananlariTemizle(gun);
  await eskiSayaclariTemizle();
  await db.delete(sema.baglantiIstekleri).where(lt(sema.baglantiIstekleri.bitis, new Date()));
  await db.delete(sema.mcpKodlar).where(lt(sema.mcpKodlar.bitis, gunOnce(1)));
  await db.delete(sema.mcpJetonlar).where(or(lt(sema.mcpJetonlar.iptal, gunOnce(30)), lt(sema.mcpJetonlar.yenilemeBitis, gunOnce(7))));
  // Kendini kaydedip bağlantı kurmamış ya da bağlantısı silinmiş uygulamalar
  const i = sema.mcpIstemciler;
  await db.delete(i).where(and(eq(i.tur, "kayit"), lt(i.olusturuldu, gunOnce(7)), sql`not exists (select 1 from mcp_jetonlar j where j.istemci_id = ${i.id})`));
  await db.delete(sema.videolar).where(and(eq(sema.videolar.durum, "hata"), lt(sema.videolar.olusturuldu, gunOnce(7))));
  await db.delete(sema.olaylar).where(lt(sema.olaylar.zaman, gunOnce(180)));
}
