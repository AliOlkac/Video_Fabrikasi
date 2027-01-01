import { and, asc, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";

/** Yayınlanan videoların sayıları. Toplamlar veritabanında alınır; kaç yayın olursa olsun hiçbiri dışarıda kalmaz. */

const h = sema.hedefler;
const p = sema.paylasimlar;
/** Marka hesaptan okunur: hesap sonradan markaya bağlanmış, paylaşım iki markaya birden gitmiş olabilir. */
const x = sema.hesaplar;
const sayi = (ad: "izlenme" | "begeni" | "yorum") => sql`(${h.istatistik}->>${sql.raw(`'${ad}'`)})::numeric`;
const izlenme = sayi("izlenme");
/** Platformun yanıt vermediği denemeler de `istatistikZamani` yazar; burada sayının gerçekten alındığı an aranır. */
const alindi = sql`case when ${h.istatistik} is not null then coalesce((${h.istatistik}->>'alindi')::timestamptz, ${h.istatistikZamani}) end`;

export type IstatistikSuzgeci = { markaId?: string; hesapId?: string; bas: Date; son: Date };

export async function yayinIstatistikleri(s: IstatistikSuzgeci, enCok: number) {
  const db = await veritabani();
  const kosul = and(eq(h.durum, "yayinda"), gte(h.bitti, s.bas), lte(h.bitti, s.son), s.markaId ? eq(x.markaId, s.markaId) : undefined, s.hesapId ? eq(h.hesapId, s.hesapId) : undefined);
  // Platformun hiç vermediği sayı 0 değil, boştur: "hiç izlenmemiş" sanılmasın.
  const topla = (ad: Parameters<typeof sayi>[0]) => sql<number | null>`sum(${sayi(ad)})`.mapWith(Number);
  const [hesaplar, yayinlar] = await Promise.all([
    db
      .select({
        hesapId: h.hesapId,
        adet: count(),
        eksik: count(sql`case when ${sayi("izlenme")} is null or ${sayi("begeni")} is null or ${sayi("yorum")} is null then 1 end`),
        izlenme: topla("izlenme"),
        begeni: topla("begeni"),
        yorum: topla("yorum"),
        enEski: sql<Date | null>`min(${alindi})`.mapWith(h.istatistikZamani),
        enYeni: sql<Date | null>`max(${alindi})`.mapWith(h.istatistikZamani),
      })
      .from(h)
      .innerJoin(x, eq(x.id, h.hesapId))
      .where(kosul)
      .groupBy(h.hesapId)
      .orderBy(sql`${topla("izlenme")} desc nulls last`, asc(h.hesapId)),
    db
      .select({ paylasimId: p.id, ad: p.ad, baslik: h.baslik, hesapId: h.hesapId, bitti: h.bitti, istatistik: h.istatistik })
      .from(h)
      .innerJoin(p, eq(p.id, h.paylasimId))
      .innerJoin(x, eq(x.id, h.hesapId))
      .where(kosul)
      .orderBy(sql`${izlenme} desc nulls last`, asc(h.id))
      .limit(enCok),
  ]);
  return { hesaplar, yayinlar, adet: hesaplar.reduce((t, s) => t + s.adet, 0) };
}

/** Markanın bugüne kadar en çok izlenen metinleri */
export async function enCokIzlenenler(markaId: string, adet: number) {
  const db = await veritabani();
  return db
    .select({ platform: h.platform, baslik: h.baslik, aciklama: h.aciklama, izlenme: sql`${izlenme}`.mapWith(Number) })
    .from(h)
    .innerJoin(x, eq(x.id, h.hesapId))
    .where(and(eq(h.durum, "yayinda"), eq(x.markaId, markaId), sql`${izlenme} > 0`))
    .orderBy(desc(izlenme), asc(h.id))
    .limit(adet);
}
