import { izinVarMi } from "@/lib/guvenlik/sayac";
import { ozet } from "@/lib/guvenlik/sifreleme";
import { hataMetni } from "@/lib/hata";
import { istemciKaydet } from "@/lib/mcp/istemciler";

const hata = (error: string, error_description: string, status = 400) => Response.json({ error, error_description }, { status, headers: { "Cache-Control": "no-store" } });

const EN_BUYUK_GOVDE = 8_000;

/** Uzunluğunu söylemeden gelen gövde de sınırı aşınca yarıda kesilir. */
async function sinirliOku(istek: Request, enCok: number): Promise<string | null> {
  const parcalar: Uint8Array[] = [];
  let boyut = 0;
  const okur = istek.body?.getReader();
  while (okur) {
    const { done, value } = await okur.read();
    if (done) break;
    boyut += value.byteLength;
    if (boyut > enCok) {
      await okur.cancel();
      return null;
    }
    parcalar.push(value);
  }
  return Buffer.concat(parcalar).toString("utf8");
}

function coz(govde: string): unknown {
  try {
    return JSON.parse(govde);
  } catch {
    return null;
  }
}

/** Kendini kaydeden istemciler (RFC 7591). Yalnızca Claude'un dönüş adresleri kabul edilir. */
export async function POST(istek: Request) {
  try {
    const ip = istek.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "bilinmiyor";
    if (!(await izinVarMi(`mcp-kayit:${ozet(ip)}`, 30, 3600)) || !(await izinVarMi("mcp-kayit:hepsi", 300, 3600))) return hata("temporarily_unavailable", "Too many registrations", 429);
    const govde = await sinirliOku(istek, EN_BUYUK_GOVDE);
    if (govde === null) return hata("invalid_client_metadata", "Request is too large", 413);
    const b = coz(govde) as { redirect_uris?: unknown; client_name?: unknown } | null;
    const istemci = await istemciKaydet({ ad: b?.client_name, donusler: b?.redirect_uris });
    if (!istemci) return hata("invalid_redirect_uri", "Only Claude callback addresses and loopback addresses are accepted");
    return Response.json(
      {
        client_id: istemci.id,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: istemci.ad,
        redirect_uris: istemci.yonlendirmeler,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (sorun) {
    console.error("İstemci kaydedilemedi:", hataMetni(sorun));
    return hata("server_error", "Temporary problem, try again", 503);
  }
}
