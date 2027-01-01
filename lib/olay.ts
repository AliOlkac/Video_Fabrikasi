import { asc, desc, eq } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";
import type { Olay } from "./db/sema";
import { kisalt } from "./metin";

export type Kim = { kim: "yonetici" | "claude" | "sistem"; istemci?: string | null };

export type YeniOlay = Kim & {
  tur: string;
  metin: string;
  paylasimId?: string | null;
  videoId?: string | null;
  hesapId?: string | null;
};

/** Panelde "neler oldu" akışında görünen kayıt. Kayıt tutulamazsa asıl işi bozmaz. */
export async function olayYaz(olay: YeniOlay): Promise<void> {
  try {
    const db = await veritabani();
    await db.insert(sema.olaylar).values({ ...olay, metin: kisalt(olay.metin, 500) });
  } catch (hata) {
    console.error("Olay kaydı yazılamadı:", hata instanceof Error ? hata.message : hata);
  }
}

/** Bir paylaşımın başından geçenler, eskiden yeniye */
export async function paylasimOlaylari(paylasimId: string): Promise<Olay[]> {
  const db = await veritabani();
  return db.select().from(sema.olaylar).where(eq(sema.olaylar.paylasimId, paylasimId)).orderBy(asc(sema.olaylar.id)).limit(100);
}

export async function sonOlaylar(sinir = 30, kim?: Olay["kim"]): Promise<Olay[]> {
  const db = await veritabani();
  return db
    .select()
    .from(sema.olaylar)
    .where(kim ? eq(sema.olaylar.kim, kim) : undefined)
    .orderBy(desc(sema.olaylar.id))
    .limit(sinir);
}
