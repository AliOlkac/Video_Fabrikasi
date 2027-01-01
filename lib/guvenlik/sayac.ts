import { and, eq, gt, lt, sql } from "drizzle-orm";
import { sema, veritabani } from "../db/baglanti";

/**
 * Belirli sürede yapılan deneme sayısını tutar ve sınır aşıldıysa false döner.
 * Sayaç veritabanında olduğu için birden çok sunucu aynı sayıyı görür.
 */
export async function izinVarMi(anahtar: string, sinir: number, sureSn: number): Promise<boolean> {
  const db = await veritabani();
  const bitis = sql`now() + make_interval(secs => ${sureSn})`;
  const [satir] = await db
    .insert(sema.sayaclar)
    .values({ anahtar, sayi: 1, bitis })
    .onConflictDoUpdate({
      target: sema.sayaclar.anahtar,
      set: {
        sayi: sql`case when ${sema.sayaclar.bitis} <= now() then 1 else ${sema.sayaclar.sayi} + 1 end`,
        bitis: sql`case when ${sema.sayaclar.bitis} <= now() then ${bitis} else ${sema.sayaclar.bitis} end`,
      },
    })
    .returning({ sayi: sema.sayaclar.sayi });
  return (satir?.sayi ?? 1) <= sinir;
}

/** Saymadan bakar. */
export async function sayacDegeri(anahtar: string): Promise<number> {
  const db = await veritabani();
  const s = sema.sayaclar;
  const [satir] = await db
    .select({ sayi: s.sayi })
    .from(s)
    .where(and(eq(s.anahtar, anahtar), gt(s.bitis, sql`now()`)));
  return satir?.sayi ?? 0;
}

export async function sayaciSil(anahtar: string): Promise<void> {
  const db = await veritabani();
  await db.delete(sema.sayaclar).where(sql`${sema.sayaclar.anahtar} = ${anahtar}`);
}

export async function eskiSayaclariTemizle(): Promise<void> {
  const db = await veritabani();
  await db.delete(sema.sayaclar).where(lt(sema.sayaclar.bitis, sql`now()`));
}
