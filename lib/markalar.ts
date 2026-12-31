import { asc, eq, sql } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";
import type { Marka } from "./db/sema";
import { IsKurali } from "./hata";
import { yeniKimlik } from "./kimlik";
import { MARKA_RENKLERI, renkGecerliMi, type MarkaRehberi, type MarkaVarsayilanlari } from "./marka-tipleri";

/**
 * Marka, birlikte yönetilen hesapların adıdır: örneğin bir kanalın YouTube,
 * TikTok, Instagram ve Facebook hesapları. Claude metin yazarken o markanın
 * rehberini okur; onay kuralı da markaya göre belirlenir.
 */

export async function markalariGetir(): Promise<Marka[]> {
  const db = await veritabani();
  return db.select().from(sema.markalar).orderBy(asc(sema.markalar.sira), asc(sema.markalar.olusturuldu));
}

export async function markaGetir(id: string): Promise<Marka | null> {
  const db = await veritabani();
  const [m] = await db.select().from(sema.markalar).where(eq(sema.markalar.id, id)).limit(1);
  return m ?? null;
}

function adiDenetle(ad: string): string {
  const temiz = ad.trim().replace(/^@+/, "").replace(/\s+/g, " ");
  if (!temiz) throw new IsKurali("Markanın adını yaz.");
  if (temiz.length > 60) throw new IsKurali("Marka adı en fazla 60 karakter olabilir.");
  return temiz;
}

const ayniAdMi = (a: string, b: string) => a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr");

export async function markaEkle(y: { ad: string; renk?: string; rehber?: MarkaRehberi }): Promise<Marka> {
  const db = await veritabani();
  const ad = adiDenetle(y.ad);
  const mevcut = await markalariGetir();
  if (mevcut.some((m) => ayniAdMi(m.ad, ad))) throw new IsKurali(`"${ad}" adında bir marka zaten var.`);
  const kullanilan = new Set(mevcut.map((m) => m.renk));
  const renk = y.renk && renkGecerliMi(y.renk) ? y.renk : (MARKA_RENKLERI.find((r) => !kullanilan.has(r.kod)) ?? MARKA_RENKLERI[mevcut.length % MARKA_RENKLERI.length]!).kod;
  const [m] = await db
    .insert(sema.markalar)
    .values({ id: yeniKimlik("mrk"), ad, renk, sira: sql`(select coalesce(max(sira), 0) + 1 from markalar)`, rehber: rehberiDuzenle(y.rehber ?? {}) })
    .returning();
  return m!;
}

/** Aynı adda marka varsa onu, yoksa yenisini verir. */
export async function markaBulYaDaEkle(ad: string): Promise<Marka> {
  const aranan = adiDenetle(ad);
  return (await markalariGetir()).find((m) => ayniAdMi(m.ad, aranan)) ?? markaEkle({ ad });
}

/** Claude markayı numarasıyla da adıyla da söyleyebilir. */
export async function markaCoz(deger: string): Promise<Marka> {
  const hepsi = await markalariGetir();
  const m = hepsi.find((x) => x.id === deger.trim() || ayniAdMi(x.ad, deger.trim()));
  if (!m) throw new IsKurali(`"${deger}" adında bir marka yok. ${hepsi.length ? `Olanlar: ${hepsi.map((x) => x.ad).join(", ")}.` : "Henüz hiç marka eklenmemiş."}`);
  return m;
}

export type MarkaDegisikligi = {
  ad?: string;
  renk?: string;
  rehber?: MarkaRehberi;
  varsayilan?: MarkaVarsayilanlari;
};

export async function markaGuncelle(id: string, y: MarkaDegisikligi): Promise<Marka> {
  const db = await veritabani();
  if (y.renk !== undefined && !renkGecerliMi(y.renk)) throw new IsKurali("Bu renk seçilemez.");
  const ad = y.ad === undefined ? undefined : adiDenetle(y.ad);
  if (ad && (await markalariGetir()).some((m) => m.id !== id && ayniAdMi(m.ad, ad))) throw new IsKurali(`"${ad}" adında başka bir marka var.`);
  const [m] = await db
    .update(sema.markalar)
    .set({
      ...(ad ? { ad } : {}),
      ...(y.renk !== undefined ? { renk: y.renk } : {}),
      ...(y.rehber !== undefined ? { rehber: rehberiDuzenle(y.rehber) } : {}),
      ...(y.varsayilan !== undefined ? { varsayilan: y.varsayilan } : {}),
      guncellendi: new Date(),
    })
    .where(eq(sema.markalar.id, id))
    .returning();
  if (!m) throw new IsKurali("Marka bulunamadı.");
  return m;
}

/** Onay kuralını yalnızca yönetici değiştirebilir; Claude'un araçları bu işleve ulaşmaz. */
export async function onayKuraliniDegistir(id: string, onayGerekli: boolean): Promise<void> {
  const db = await veritabani();
  await db.update(sema.markalar).set({ onayGerekli, guncellendi: new Date() }).where(eq(sema.markalar.id, id));
}

export async function markaSil(id: string): Promise<void> {
  const db = await veritabani();
  await db.delete(sema.markalar).where(eq(sema.markalar.id, id));
}

function rehberiDuzenle(r: MarkaRehberi): MarkaRehberi {
  const metin = (s: string | undefined, sinir: number) => s?.trim().slice(0, sinir) || undefined;
  const liste = (l: string[] | undefined) => {
    const temiz = [...new Set((l ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 60);
    return temiz.length ? temiz : undefined;
  };
  return Object.fromEntries(
    Object.entries({
      tanitim: metin(r.tanitim, 2000),
      hedefKitle: metin(r.hedefKitle, 1000),
      ton: metin(r.ton, 1000),
      dil: metin(r.dil, 20),
      sabitEtiketler: liste(r.sabitEtiketler),
      yasakliKelimeler: liste(r.yasakliKelimeler),
      kurallar: metin(r.kurallar, 4000),
    }).filter(([, v]) => v !== undefined),
  );
}
