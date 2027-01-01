import { and, asc, count, desc, eq, gte, isNotNull, lte, max, min, sql } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";

/** Yayınlanan videoların sayıları. Toplamlar veritabanında alınır; kaç yayın olursa olsun hiçbiri dışarıda kalmaz. */

const h = sema.hedefler;
const p = sema.paylasimlar;
const sayi = (ad: "izlenme" | "begeni" | "yorum") => sql`(${h.istatistik}->>${sql.raw(`'${ad}'`)})::numeric`;
const izlenme = sayi("izlenme");

export type IstatistikSuzgeci = { markaId?: string; hesapId?: string; bas: Date; son: Date };

export async function yayinIstatistikleri(s: IstatistikSuzgeci, enCok: number) {
  const db = await veritabani();
  const kosul = and(eq(h.durum, "yayinda"), gte(h.bitti, s.bas), lte(h.bitti, s.son), s.markaId ? eq(p.markaId, s.markaId) : undefined, s.hesapId ? eq(h.hesapId, s.hesapId) : undefined);
  const topla = (ad: Parameters<typeof sayi>[0]) => sql`coalesce(sum(${sayi(ad)}), 0)`.mapWith(Number);
  const [hesaplar, yayinlar] = await Promise.all([
    db
      .select({
        hesapId: h.hesapId,
        adet: count(),
        sayisiz: count(sql`case when ${h.istatistik} is null then 1 end`),
        izlenme: topla("izlenme"),
        begeni: topla("begeni"),
        yorum: topla("yorum"),
        enEski: min(h.istatistikZamani),
        enYeni: max(h.istatistikZamani),
      })
      .from(h)
      .innerJoin(p, eq(p.id, h.paylasimId))
      .where(kosul)
      .groupBy(h.hesapId)
      .orderBy(desc(topla("izlenme"))),
    db
      .select({ paylasimId: p.id, ad: p.ad, baslik: h.baslik, hesapId: h.hesapId, bitti: h.bitti, istatistik: h.istatistik })
      .from(h)
      .innerJoin(p, eq(p.id, h.paylasimId))
      .where(kosul)
      .orderBy(sql`${izlenme} desc nulls last`, asc(h.id))
      .limit(enCok),
  ]);
  return { hesaplar, yayinlar, adet: hesaplar.reduce((t, x) => t + x.adet, 0) };
}

/** Markanın bugüne kadar en çok izlenen metinleri */
export async function enCokIzlenenler(markaId: string, adet: number) {
  const db = await veritabani();
  return db
    .select({ platform: h.platform, baslik: h.baslik, aciklama: h.aciklama, izlenme: sql`${izlenme}`.mapWith(Number) })
    .from(h)
    .innerJoin(p, eq(p.id, h.paylasimId))
    .where(and(eq(h.durum, "yayinda"), eq(p.markaId, markaId), isNotNull(h.istatistik), sql`${izlenme} > 0`))
    .orderBy(desc(izlenme), asc(h.id))
    .limit(adet);
}
