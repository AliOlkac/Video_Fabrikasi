import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { sema, veritabani } from "./db/baglanti";

/** Panelin genel ayarları. Kayıt yoksa buradaki varsayılan geçerlidir. */
const AYARLAR = {
  /** Panelin canlı adresi. Platformlara verilen dönüş adresleri buna göre kurulur. */
  panelAdresi: z.string().nullable().default(null),
  saatDilimi: z.string().default("Europe/Istanbul"),
  /** Yayınlanan videonun dosyası kaç gün sonra depodan silinsin. null = hiç silme. */
  temizlikGunu: z.number().int().min(1).max(365).nullable().default(7),
  /** Vercel planındaki video deposunun büyüklüğü (GB). Ücretsiz planda 1. */
  depoSiniriGb: z.number().int().min(1).max(1000).default(1),
  /** Deponun son kontrolde bulunan arızası; yoksa null */
  depoSorunu: z.string().nullable().default(null),
  /** Gizlilik sayfasında görünecek ad ve iletişim adresi */
  sahipAdi: z.string().default(""),
  sahipEposta: z.string().default(""),
  /** Son kontrol turunun zamanı (ISO) */
  sonTur: z.string().nullable().default(null),
} as const;

export type AyarAdi = keyof typeof AYARLAR;
export type AyarDegeri<A extends AyarAdi> = z.infer<(typeof AYARLAR)[A]>;

export async function ayarOku<A extends AyarAdi>(ad: A): Promise<AyarDegeri<A>> {
  const db = await veritabani();
  const [satir] = await db.select().from(sema.ayarlar).where(eq(sema.ayarlar.anahtar, ad)).limit(1);
  const sonuc = AYARLAR[ad].safeParse(satir?.deger);
  return (sonuc.success ? sonuc.data : AYARLAR[ad].parse(undefined)) as AyarDegeri<A>;
}

export async function ayarYaz<A extends AyarAdi>(ad: A, deger: AyarDegeri<A>): Promise<void> {
  const gecerli = AYARLAR[ad].parse(deger);
  const db = await veritabani();
  await db
    .insert(sema.ayarlar)
    .values({ anahtar: ad, deger: sql`${JSON.stringify(gecerli)}::jsonb` })
    .onConflictDoUpdate({
      target: sema.ayarlar.anahtar,
      set: { deger: sql`${JSON.stringify(gecerli)}::jsonb`, guncellendi: new Date() },
    });
}
