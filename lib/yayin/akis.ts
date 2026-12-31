import { RetryableError, sleep } from "workflow";
import { and, eq, inArray } from "drizzle-orm";
import { sema, veritabani } from "../db/baglanti";
import { hedefiKontrolEt, hedefiYurut, type Yurutme } from "./motor";

/**
 * Bir paylaşımın zamanlayıcısı. Vercel Workflow saati gelene kadar bedelsiz
 * bekletir, sonra her hesabı ayrı bir adımda yayınlar. Burada hiçbir bilgi
 * tutulmaz: ne yapılacağına her adımda veritabanına bakılarak karar verilir.
 */
export async function yayinAkisi(paylasimId: string, surum: number, zamanMs: number | null) {
  "use workflow";
  if (zamanMs) await sleep(new Date(zamanMs));
  const hedefler = await hedefleriListele(paylasimId, surum);
  await Promise.all(hedefler.map((id) => hedefAkisi(id, surum)));
  if (hedefler.length === 0) return;
  await sleep("11m");
  await kontrolAdimi(paylasimId);
}

async function hedefAkisi(hedefId: string, surum: number) {
  // Bir yayın en çok birkaç saat sürer; sınır yalnızca sonsuz döngüye karşıdır.
  for (let i = 0; i < 150; i++) {
    const s = await yurutmeAdimi(hedefId, surum);
    if (s.tur !== "bekle") return;
    await sleep(s.saniye * 1000);
  }
}

/** Fonksiyon 300 saniyede kesilir ve adım bir dakika geç başlayabilir. */
const ADIM_SURESI_MS = 210_000;
/** Veritabanına ulaşılamazsa adım bu aralıkla yeniden denenir. */
const YENIDEN = { retryAfter: "2m" } as const;

async function hedefleriListele(paylasimId: string, surum: number): Promise<string[]> {
  "use step";
  try {
    const db = await veritabani();
    const satirlar = await db
      .select({ id: sema.hedefler.id })
      .from(sema.hedefler)
      .innerJoin(sema.paylasimlar, eq(sema.paylasimlar.id, sema.hedefler.paylasimId))
      .where(and(eq(sema.hedefler.paylasimId, paylasimId), eq(sema.paylasimlar.surum, surum), eq(sema.paylasimlar.durum, "onaylandi"), inArray(sema.hedefler.durum, ["bekliyor", "yayinlaniyor"])));
    return satirlar.map((s) => s.id);
  } catch (hata) {
    throw new RetryableError(`Paylaşım okunamadı: ${String(hata)}`, YENIDEN);
  }
}
hedefleriListele.maxRetries = 20;

async function yurutmeAdimi(hedefId: string, surum: number): Promise<Yurutme> {
  "use step";
  try {
    return await hedefiYurut(hedefId, surum, ADIM_SURESI_MS);
  } catch (hata) {
    throw new RetryableError(`Yayın adımı tamamlanamadı: ${String(hata)}`, YENIDEN);
  }
}
yurutmeAdimi.maxRetries = 20;

async function kontrolAdimi(paylasimId: string): Promise<void> {
  "use step";
  const db = await veritabani();
  const satirlar = await db.select({ id: sema.hedefler.id }).from(sema.hedefler).where(eq(sema.hedefler.paylasimId, paylasimId));
  for (const s of satirlar) await hedefiKontrolEt(s.id);
}
