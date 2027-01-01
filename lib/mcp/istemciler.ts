import { and, eq, gt, sql } from "drizzle-orm";
import { sema, veritabani } from "../db/baglanti";
import { guvenliGet } from "../guvenlik/guvenli-indir";
import { hataMetni } from "../hata";
import { yeniKimlik } from "../kimlik";

/**
 * Panele bağlanmak isteyen uygulamanın kimliği. İzin verildikten sonra dönülecek
 * adres burada belirlenir; yalnızca Claude'un kendi adresleri ve bu
 * bilgisayardaki bir program (Claude Code) kabul edilir.
 */

export type Istemci = { id: string; ad: string; yonlendirmeler: string[] };

const CLAUDE_DONUSLERI = new Set(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]);

/** Claude'un yayımladığı kimlikler. İçerikleri burada durur, her girişte internetten okunmaz. */
const BILINEN: Record<string, Istemci> = Object.fromEntries(
  [
    { id: "https://claude.ai/oauth/mcp-oauth-client-metadata", ad: "Claude", yonlendirmeler: ["https://claude.ai/api/mcp/auth_callback"] },
    { id: "https://claude.ai/oauth/claude-code-client-metadata", ad: "Claude Code", yonlendirmeler: ["http://localhost/callback", "http://127.0.0.1/callback"] },
  ].map((i) => [i.id, i]),
);

const YEREL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function yerelAdres(adres: string): URL | null {
  try {
    const u = new URL(adres);
    return u.protocol === "http:" && YEREL.has(u.hostname) && !u.username && !u.password && !u.hash ? u : null;
  } catch {
    return null;
  }
}

/** Bu bilgisayardaki bir programa mı dönülüyor? */
export const yerelMi = (adres: string): boolean => yerelAdres(adres) !== null;

/** Kaydedilebilecek dönüş adresi: Claude ya da bu bilgisayar */
export const donusKabulEdilirMi = (adres: string): boolean => adres.length <= 300 && (CLAUDE_DONUSLERI.has(adres) || yerelMi(adres));

/** Harfi harfine aynı olmalı. Yalnızca bu bilgisayardaki adreste kapı numarası her seferinde değişebilir. */
export function donusUygunMu(istenen: string, kayitli: readonly string[]): boolean {
  if (kayitli.includes(istenen)) return true;
  const i = yerelAdres(istenen);
  if (!i) return false;
  return kayitli.some((k) => {
    const u = yerelAdres(k);
    return u !== null && u.hostname === i.hostname && u.pathname === i.pathname && u.search === i.search;
  });
}

const EN_BUYUK_BELGE = 64 * 1024;

/** Claude'un ileride yayımlayabileceği yeni kimlik belgesi. Yalnızca Claude'un kendi sitelerinden okunur. */
async function belgeyiOku(id: string): Promise<Istemci | null> {
  const { hostname } = new URL(id);
  if (!/^(claude\.ai|claude\.com|[\w-]+\.claude\.(ai|com))$/.test(hostname)) return null;
  const db = await veritabani();
  const m = sema.mcpIstemciler;
  const [kayitli] = await db
    .select()
    .from(m)
    .where(and(eq(m.id, id), eq(m.tur, "belge"), gt(m.guncellendi, new Date(Date.now() - 86_400_000))))
    .limit(1);
  if (kayitli) return kayitli;
  try {
    const { durum, govde } = await guvenliGet(id, { basliklar: { accept: "application/json" }, zamanAsimiMs: 5_000, yonlendirme: 0 });
    const parcalar: Buffer[] = [];
    let boyut = 0;
    for await (const p of govde) {
      boyut += (p as Buffer).byteLength;
      if (durum !== 200 || boyut > EN_BUYUK_BELGE) {
        govde.destroy();
        return null;
      }
      parcalar.push(p as Buffer);
    }
    const belge = JSON.parse(Buffer.concat(parcalar).toString("utf8")) as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
    const donusler = Array.isArray(belge.redirect_uris) ? belge.redirect_uris.filter((d): d is string => typeof d === "string" && donusKabulEdilirMi(d)) : [];
    if (belge.client_id !== id || donusler.length === 0) return null;
    const istemci = { id, ad: adiDuzenle(belge.client_name), yonlendirmeler: donusler };
    await db
      .insert(m)
      .values({ ...istemci, tur: "belge" })
      .onConflictDoUpdate({ target: m.id, set: { ...istemci, tur: "belge", guncellendi: new Date() } });
    return istemci;
  } catch (hata) {
    console.error("İstemci belgesi okunamadı:", id, hataMetni(hata));
    return null;
  }
}

function adiDuzenle(ad: unknown): string {
  const temiz =
    typeof ad === "string"
      ? ad
          .replace(/[\p{C}<>]/gu, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 60)
      : "";
  return temiz || "Adsız uygulama";
}

export async function istemciBul(id: string): Promise<Istemci | null> {
  if (Object.hasOwn(BILINEN, id)) return BILINEN[id]!;
  if (id.length > 300) return null;
  if (id.startsWith("https://")) return URL.canParse(id) ? belgeyiOku(id) : null;
  const db = await veritabani();
  const [i] = await db
    .select()
    .from(sema.mcpIstemciler)
    .where(and(eq(sema.mcpIstemciler.id, id), eq(sema.mcpIstemciler.tur, "kayit")))
    .limit(1);
  return i ?? null;
}

/** Hiç bağlantı kurmamış kayıtlardan en çok bu kadarı tutulur; kayıt kapısı girişsiz herkese açıktır. */
const EN_COK_BOS_KAYIT = 500;

/** Kendini kaydeden istemci (Dynamic Client Registration). Kabul edilmeyen adres varsa null. */
export async function istemciKaydet(y: { ad: unknown; donusler: unknown }): Promise<Istemci | null> {
  const donusler = Array.isArray(y.donusler) ? y.donusler : [];
  if (donusler.length === 0 || donusler.length > 10 || !donusler.every((d): d is string => typeof d === "string" && donusKabulEdilirMi(d))) return null;
  const istemci = { id: yeniKimlik("ist"), ad: adiDuzenle(y.ad), yonlendirmeler: donusler };
  const db = await veritabani();
  await db.insert(sema.mcpIstemciler).values({ ...istemci, tur: "kayit" });
  await db.execute(sql`
    delete from mcp_istemciler where id in (
      select i.id from mcp_istemciler i
      where i.tur = 'kayit' and not exists (select 1 from mcp_jetonlar j where j.istemci_id = i.id)
      order by i.olusturuldu desc, i.id offset ${EN_COK_BOS_KAYIT}
    )`);
  return istemci;
}
