import { isIPv6 } from "node:net";
import { headers } from "next/headers";
import { ayarOku, ayarYaz } from "./ayarlar";

/** İsteğin geldiği adres: https://panel.example.com */
export async function istekAdresi(): Promise<string> {
  const b = await headers();
  const sunucu = b.get("x-forwarded-host") ?? b.get("host") ?? "localhost:3000";
  const yerel = /^(localhost|127\.0\.0\.1)(:|$)/.test(sunucu);
  return `${b.get("x-forwarded-proto")?.split(",")[0] ?? (yerel ? "http" : "https")}://${sunucu}`;
}

/**
 * Vercel her kurulum için ayrıca değişen bir adres üretir (panel-abc123.vercel.app).
 * O adresle girilmişse projenin kalıcı adresi yeğlenir; platformlara verilen
 * dönüş adresi böylece her kurulumda aynı kalır.
 */
export function kaliciAdres(istek: string, uretim = process.env.VERCEL_PROJECT_PRODUCTION_URL): string {
  const sunucu = new URL(istek).hostname;
  return uretim && sunucu.endsWith(".vercel.app") && sunucu !== uretim ? `https://${uretim}` : istek;
}

/** Panelin kalıcı adresi. İlk girişte kendiliğinden belirlenir, ayarlardan değiştirilebilir. */
export async function panelAdresi(): Promise<string> {
  const kayitli = await ayarOku("panelAdresi");
  if (kayitli) return kayitli;
  const adres = kaliciAdres(await istekAdresi());
  await ayarYaz("panelAdresi", adres);
  return adres;
}

/** Girişten sonra dönülecek yer yalnızca panelin kendi içinde olabilir. */
export function guvenliYol(yol: unknown): string {
  if (typeof yol !== "string" || !yol.startsWith("/") || /[\u0000-\u001f\\]/.test(yol)) return "/";
  // Tarayıcının göreceği hâline bakılır: "/.//baska.site" düzleşince "//baska.site" olur ve panelden çıkar.
  const kok = "https://panel.invalid";
  if (!URL.canParse(yol, kok)) return "/";
  const u = new URL(yol, kok);
  return u.origin === kok && !u.pathname.startsWith("//") ? `${u.pathname}${u.search}` : "/";
}

/**
 * Deneme sayaçlarında isteği yapanı ayırt eden adres. IPv6'da bir evin ya da
 * sunucunun milyarlarca adresi vardır; hepsi aynı kişi sayılsın diye ilk yarısı alınır.
 */
export function istemciAgi(basliklar: Pick<Headers, "get">): string {
  const ip = basliklar.get("x-forwarded-for")?.split(",")[0]?.trim() || "bilinmiyor";
  if (!isIPv6(ip)) return ip;
  const dort = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (dort) return dort;
  const [bas = "", son] = ip.split("%")[0]!.toLowerCase().split("::");
  const sol = bas ? bas.split(":") : [];
  const sag = son ? son.split(":") : [];
  const hepsi = son === undefined ? sol : [...sol, ...Array<string>(Math.max(0, 8 - sol.length - sag.length)).fill("0"), ...sag];
  return hepsi
    .slice(0, 4)
    .map((p) => parseInt(p, 16).toString(16))
    .join(":");
}
