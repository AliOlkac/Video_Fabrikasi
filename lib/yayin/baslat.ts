import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { sema, veritabani } from "../db/baglanti";
import type { Paylasim } from "../db/sema";
import { hataMetni } from "../hata";
import { yayinAkisi } from "./akis";

/**
 * Zamanlayıcı en çok bu kadar önceden kurulur. Vercel'in ücretsiz planı eski
 * kurulumları 30 gün sonra sildiği için haftalarca bekleyen zamanlayıcı
 * güvenilir olmaz; daha ileri tarihlileri günlük tur sırası gelince kurar.
 */
export const KURMA_UFKU_MS = 48 * 60 * 60_000;

/**
 * Onaylı paylaşımın zamanlayıcısını kurar. Aynı sürüm için kaç kez çağrılırsa
 * çağrılsın tek zamanlayıcı çalışır. Kurulamazsa istisna atmaz: kayıt "kurulmadı"
 * olarak kalır, süpürme turu yeniden dener.
 *
 * @param kurtarma Takılmış yayını yeniden canlandırırken verilen ek anahtar
 */
export async function yayiniBaslat(p: Pick<Paylasim, "id" | "surum" | "zaman">, kurtarma?: string): Promise<boolean> {
  const simdi = Date.now();
  const zaman = p.zaman?.getTime() ?? 0;
  if (zaman > simdi + KURMA_UFKU_MS) return false;
  try {
    await start(yayinAkisi, [p.id, p.surum, zaman > simdi ? zaman : null], {
      hook: { token: `yayin:${p.id}:${p.surum}${kurtarma ? `:${kurtarma}` : ""}` },
    });
  } catch (hata) {
    if (!HookConflictError.is(hata)) {
      console.error("Zamanlayıcı kurulamadı:", p.id, hataMetni(hata));
      return false;
    }
  }
  const db = await veritabani();
  await db.update(sema.paylasimlar).set({ kurulanSurum: p.surum }).where(eq(sema.paylasimlar.id, p.id));
  return true;
}
