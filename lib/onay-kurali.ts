import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { sema, veritabani, type Islem } from "./db/baglanti";
import type { Marka } from "./db/sema";
import { olayYaz } from "./olay";

/**
 * Hangi paylaşım yöneticinin onayını bekler, kural değişince ne olur? Claude'un
 * araçları bu dosyadaki değiştiren işlevlere ulaşmaz.
 */

/** Hesaplardan birinin markası onay istiyorsa paylaşımın tamamı onaya gider. Markasız hesap da onay ister. */
function kuralaBak(hesaplar: readonly { markaId: string | null }[], markalar: readonly Marka[]): boolean {
  return hesaplar.some((h) => markalar.find((m) => m.id === h.markaId)?.onayGerekli ?? true);
}

/**
 * Bu hesaplara giden paylaşım onay ister mi? Satırlar kilitlenerek okunur: yönetici
 * kuralı tam bu sırada değiştiriyorsa yeni hâli beklenir, arada onaysız paylaşım kaçmaz.
 */
export async function onayGerekirMi(tx: Islem, hesapIdler: readonly string[]): Promise<boolean> {
  const { hesaplar, markalar } = sema;
  const bunlar = await tx
    .select({ markaId: hesaplar.markaId })
    .from(hesaplar)
    .where(inArray(hesaplar.id, [...hesapIdler]))
    .orderBy(asc(hesaplar.id))
    .for("share");
  const markaIdler = [...new Set(bunlar.map((h) => h.markaId).filter((m): m is string => m !== null))];
  const kurallar = markaIdler.length ? await tx.select().from(markalar).where(inArray(markalar.id, markaIdler)).orderBy(asc(markalar.id)).for("share") : [];
  return bunlar.length === 0 || kuralaBak(bunlar, kurallar);
}

/**
 * Yönetici bu videoyu bu hesaplardan biri için daha önce geri çevirmiş, iptal etmiş
 * ya da hesaptan vazgeçmiş mi, ya da platform dosyayı orada reddetmiş mi? Öyleyse onay istemeyen markada bile önce ona sorulur.
 */
export async function yoneticiDurdurmus(tx: Islem, videoId: string, hesapIdler: readonly string[]): Promise<boolean> {
  if (!hesapIdler.length) return false;
  const o = sema.olaylar;
  const [satir] = await tx
    .select({ id: o.id })
    .from(o)
    .innerJoin(sema.paylasimlar, eq(sema.paylasimlar.id, o.paylasimId))
    .innerJoin(sema.hedefler, eq(sema.hedefler.paylasimId, o.paylasimId))
    .where(
      and(
        eq(o.kim, "yonetici"),
        inArray(o.tur, ["paylasim_geri_gonderildi", "paylasim_iptal", "hesaptan_vazgecildi"]),
        eq(sema.paylasimlar.videoId, videoId),
        inArray(sema.hedefler.hesapId, [...hesapIdler]),
        sql`(${o.hesapId} is null or ${o.hesapId} = ${sema.hedefler.hesapId})`,
      ),
    )
    .limit(1);
  if (satir) return true;
  const h = sema.hedefler;
  const [ret] = await tx
    .select({ id: h.id })
    .from(h)
    .innerJoin(sema.paylasimlar, eq(sema.paylasimlar.id, h.paylasimId))
    .where(and(eq(sema.paylasimlar.videoId, videoId), inArray(h.hesapId, [...hesapIdler]), sql`${h.adim} ->> 'ret' = 'true'`))
    .limit(1);
  return Boolean(ret);
}

/**
 * Onay kuralını etkileyen bir değişikliği yapar ve aynı işlemde, marka kuralıyla
 * onaylanmış ama artık yöneticinin onayı gereken paylaşımları onaya döndürür.
 * Yayını başlamış olanlara dokunmaz. Onaya dönen paylaşım sayısını verir.
 */
async function kuralDegissin(degistir: (tx: Islem) => Promise<unknown>): Promise<number> {
  const db = await veritabani();
  const donen = await db.transaction(async (tx) => {
    const p = sema.paylasimlar;
    const kuralla = () =>
      tx
        .select({ id: p.id, ad: p.ad, surum: p.surum })
        .from(p)
        .where(and(eq(p.durum, "onaylandi"), eq(p.onaylayan, "marka_kurali")))
        .orderBy(asc(p.id))
        .for("update");
    // Önce paylaşımlar, sonra kural kilitlenir. Claude'un düzenlemesi de aynı sırayı izler; iki işlem birbirini kilitleyip düşürmez.
    await kuralla();
    await degistir(tx);
    const adaylar = await kuralla();
    if (!adaylar.length) return [];
    const [markalar, hedefler] = await Promise.all([
      tx.select().from(sema.markalar),
      tx
        .select({ paylasimId: sema.hedefler.paylasimId, durum: sema.hedefler.durum, basladi: sema.hedefler.basladi, markaId: sema.hesaplar.markaId })
        .from(sema.hedefler)
        .innerJoin(sema.hesaplar, eq(sema.hesaplar.id, sema.hedefler.hesapId))
        .where(
          inArray(
            sema.hedefler.paylasimId,
            adaylar.map((x) => x.id),
          ),
        ),
    ]);
    const donecek = adaylar.filter((x) => {
      const bunun = hedefler.filter((h) => h.paylasimId === x.id);
      const bekleyen = bunun.filter((h) => h.durum === "bekliyor");
      const suruyor = bunun.some((h) => h.durum === "yayinlaniyor" || (h.durum === "bekliyor" && h.basladi));
      return bekleyen.length > 0 && !suruyor && kuralaBak(bekleyen, markalar);
    });
    for (const x of donecek) {
      await tx
        .update(p)
        .set({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, surum: x.surum + 1, guncellendi: new Date() })
        .where(eq(p.id, x.id));
    }
    return donecek;
  });
  for (const x of donen) {
    await olayYaz({ kim: "sistem", tur: "onaya_dondu", metin: `Onay kuralı değişti, onayına döndü: ${x.ad}`, paylasimId: x.id });
  }
  return donen.length;
}

/** Hesap başka bir yoldan markaya bağlandıysa (yeniden eklenen hesap) kuralı yeniden uygular. */
export async function kuraliGozdenGecir(): Promise<number> {
  return kuralDegissin(async () => {});
}

/** Onay kuralını yalnızca yönetici değiştirebilir. */
export async function onayKuraliniDegistir(markaId: string, onayGerekli: boolean): Promise<number> {
  return kuralDegissin((tx) => tx.update(sema.markalar).set({ onayGerekli, guncellendi: new Date() }).where(eq(sema.markalar.id, markaId)));
}

/** Silinen markanın hesapları markasız kalır; markasız hesap her zaman onay ister. */
export async function markaSil(markaId: string): Promise<number> {
  return kuralDegissin(async (tx) => {
    await tx.update(sema.hesaplar).set({ markaId: null, guncellendi: new Date() }).where(eq(sema.hesaplar.markaId, markaId));
    await tx.delete(sema.markalar).where(eq(sema.markalar.id, markaId));
  });
}

export async function hesabiMarkayaBagla(hesapId: string, markaId: string | null): Promise<number> {
  return kuralDegissin((tx) => tx.update(sema.hesaplar).set({ markaId, guncellendi: new Date() }).where(eq(sema.hesaplar.id, hesapId)));
}

/** Kural değişince yöneticiye söylenecek ek cümle */
export function onayaDonen(adet: number): string {
  return adet ? ` Sırada bekleyen ${adet} paylaşım da onayına döndü.` : "";
}
