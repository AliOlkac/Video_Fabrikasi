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
  return typeof yol === "string" && /^\/(?![/\\])/.test(yol) && !/[\u0000-\u001f\\]/.test(yol) ? yol : "/";
}
