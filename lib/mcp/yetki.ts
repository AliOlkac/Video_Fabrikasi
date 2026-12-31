import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { sema, veritabani } from "../db/baglanti";
import { coz, esitMi, ozet, rastgele, sifrele } from "../guvenlik/sifreleme";
import { kanonikKaynak, mcpAdresi } from "./adres";
import { donusUygunMu, istemciBul, yerelMi, type Istemci } from "./istemciler";
import { baglantiyiKes, jetonVer, KAPSAM, type JetonCifti } from "./jetonlar";

/**
 * Claude'un "Bağlan" yolculuğu (OAuth 2.1, yalnızca PKCE'li yetki kodu):
 * Claude izin sayfasını açar, yönetici izin verir, tek kullanımlık bir kod
 * Claude'a döner, Claude kodu erişim jetonuna çevirir.
 */

const KOD_OMRU_MS = 60_000;
const TALEP_OMRU_MS = 15 * 60_000;
const TALEP_BAGLAMI = "mcp-yetki-talebi";

export type YetkiTalebi = {
  istemci: Pick<Istemci, "id" | "ad">;
  donus: string;
  durum: string | null;
  meydanOkuma: string;
  kaynak: string;
  kapsam: string;
  koken: string;
  bitis: number;
};

export type YetkiSonucu =
  | { tur: "sor"; talep: YetkiTalebi }
  /** Hata Claude'a bildirilir: tarayıcı bu adrese yönlenir. */
  | { tur: "geri"; adres: string }
  /** Kime dönüleceği güvenilir değil: hiçbir yere yönlendirilmez, sayfada gösterilir. */
  | { tur: "hata"; mesaj: string };

function donusAdresi(t: Pick<YetkiTalebi, "donus" | "durum" | "koken">, ek: Record<string, string>): string {
  const u = new URL(t.donus);
  for (const [ad, deger] of Object.entries(ek)) u.searchParams.set(ad, deger);
  if (t.durum !== null) u.searchParams.set("state", t.durum);
  // Claude, yanıtın gerçekten bu panelden geldiğini bu değerle denetler.
  u.searchParams.set("iss", t.koken);
  return u.toString();
}

/** İzin sayfasına gelen isteği denetler. */
export async function yetkiTalebiniOku(sorgu: Record<string, string | string[] | undefined>, koken: string): Promise<YetkiSonucu> {
  const oku = (ad: string) => (typeof sorgu[ad] === "string" && sorgu[ad].length <= 2000 ? sorgu[ad] : null);
  const istemciId = oku("client_id");
  const donus = oku("redirect_uri");
  const istemci = istemciId ? await istemciBul(istemciId) : null;
  if (!istemci) {
    console.warn("Tanınmayan MCP istemcisi:", istemciId?.slice(0, 200) ?? "(yok)");
    return { tur: "hata", mesaj: "Bağlanmak isteyen uygulama tanınmadı. Claude'da bağlantıyı silip yeniden ekle." };
  }
  if (!donus || !donusUygunMu(donus, istemci.yonlendirmeler)) {
    console.warn("Kabul edilmeyen dönüş adresi:", donus?.slice(0, 200) ?? "(yok)", istemci.id);
    return { tur: "hata", mesaj: "İzin verildikten sonra dönülecek adres Claude'a ait değil. Bu isteği sen başlatmadıysan sayfayı kapat." };
  }

  const durum = oku("state");
  const geri = (error: string, error_description: string): YetkiSonucu => ({ tur: "geri", adres: donusAdresi({ donus, durum, koken }, { error, error_description }) });
  if (oku("response_type") !== "code") return geri("unsupported_response_type", "Only response_type=code is supported");
  const meydanOkuma = oku("code_challenge");
  if (oku("code_challenge_method") !== "S256" || !meydanOkuma || !/^[\w-]{43}$/.test(meydanOkuma)) return geri("invalid_request", "PKCE with S256 is required");
  const kaynak = mcpAdresi(koken);
  const istenenKaynak = sorgu.resource === undefined ? kaynak : kanonikKaynak(oku("resource") ?? "");
  if (istenenKaynak !== kanonikKaynak(kaynak)) return geri("invalid_target", `The resource must be ${kaynak}`);
  // Tek yetki vardır; `offline_access` yalnızca "bağlantı kalıcı olsun" demektir.
  const kapsam = [KAPSAM, ...((oku("scope") ?? "").split(" ").includes("offline_access") ? ["offline_access"] : [])].join(" ");
  return {
    tur: "sor",
    talep: { istemci: { id: istemci.id, ad: yerelMi(donus) ? istemci.ad : "Claude" }, donus, durum, meydanOkuma, kaynak, kapsam, koken, bitis: Date.now() + TALEP_OMRU_MS },
  };
}

/** Yöneticinin ekranda gördüğü istek mühürlenir; formdan dönerken değiştirilemez. */
export const talebiMuhurle = (t: YetkiTalebi): string => sifrele(JSON.stringify(t), TALEP_BAGLAMI);

export function talebiAc(muhur: string): YetkiTalebi | null {
  try {
    const t = JSON.parse(coz(muhur, TALEP_BAGLAMI)) as YetkiTalebi;
    return t.bitis > Date.now() ? t : null;
  } catch {
    return null;
  }
}

/** Yönetici izin verdi: tek kullanımlık kod üretir, Claude'a dönülecek adresi verir. */
export async function izinVer(t: YetkiTalebi): Promise<string> {
  const kod = rastgele();
  const db = await veritabani();
  await db.insert(sema.mcpKodlar).values({
    ozet: ozet(kod),
    istemciId: t.istemci.id,
    istemciAdi: t.istemci.ad,
    yonlendirme: t.donus,
    meydanOkuma: t.meydanOkuma,
    kaynak: t.kaynak,
    kapsam: t.kapsam,
    bitis: new Date(Date.now() + KOD_OMRU_MS),
  });
  return donusAdresi(t, { code: kod });
}

export const izinVerme = (t: YetkiTalebi): string => donusAdresi(t, { error: "access_denied", error_description: "The owner declined the request" });

/** Kodu jetona çevirir. Kod bir kez işler; ikinci kez gelirse o koddan doğan bağlantı da kapatılır. */
export async function koduCevir(y: { kod: string; istemciId: string; donus: string; dogrulayici: string; kaynak: string | null }): Promise<JetonCifti | null> {
  const db = await veritabani();
  const k = sema.mcpKodlar;
  const kodOzeti = ozet(y.kod);
  const [kod] = await db
    .update(k)
    .set({ kullanildi: new Date() })
    .where(and(eq(k.ozet, kodOzeti), isNull(k.kullanildi), gt(k.bitis, new Date())))
    .returning();
  if (!kod) {
    const [eski] = await db.select({ jetonId: k.jetonId }).from(k).where(eq(k.ozet, kodOzeti)).limit(1);
    if (eski?.jetonId) await baglantiyiKes(eski.jetonId, "Güvenlik için kapatıldı: izin kodu ikinci kez kullanıldı");
    return null;
  }
  const kanit = /^[\w.~-]{43,128}$/.test(y.dogrulayici) ? createHash("sha256").update(y.dogrulayici).digest("base64url") : "";
  if (kod.istemciId !== y.istemciId || kod.yonlendirme !== y.donus || !esitMi(kanit, kod.meydanOkuma)) return null;
  if (y.kaynak !== null && kanonikKaynak(y.kaynak) !== kanonikKaynak(kod.kaynak)) return null;
  const { id, ...cift } = await jetonVer({ istemciId: kod.istemciId, istemciAdi: kod.istemciAdi, kapsam: kod.kapsam, kaynak: kod.kaynak });
  await db.update(k).set({ jetonId: id }).where(eq(k.ozet, kodOzeti));
  return cift;
}
