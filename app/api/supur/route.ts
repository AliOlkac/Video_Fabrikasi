import { esitMi } from "@/lib/guvenlik/sifreleme";
import { ortamEksikleri } from "@/lib/ortam";
import { supur } from "@/lib/yayin/supur";

export const maxDuration = 300;

/** Vercel'in günde bir kez çağırdığı kontrol turu. Sık çağrılması bir şeyi değiştirmez. */
export async function GET(istek: Request): Promise<Response> {
  const gizli = process.env.CRON_SECRET;
  if (gizli && !esitMi(istek.headers.get("authorization") ?? "", `Bearer ${gizli}`)) return new Response("Yetkisiz", { status: 401 });
  if (ortamEksikleri().length) return Response.json({ tamam: false }, { status: 503 });
  return Response.json({ tamam: true, calisti: await supur({ gunluk: true }) });
}
