import { hataMetni } from "@/lib/hata";
import { ERISIM_SURESI_SN, jetonYenile, type JetonCifti } from "@/lib/mcp/jetonlar";
import { koduCevir } from "@/lib/mcp/yetki";

const yanit = (govde: object, status = 200) => Response.json(govde, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
const hata = (error: string, error_description: string, status = 400) => yanit({ error, error_description }, status);

function ver(cift: JetonCifti | null): Response {
  if (!cift) return hata("invalid_grant", "The code or token is invalid, expired or already used");
  return yanit({ access_token: cift.erisim, token_type: "Bearer", expires_in: ERISIM_SURESI_SN, refresh_token: cift.yenileme, scope: cift.kapsam });
}

/** Claude izin kodunu jetona çevirir ya da süresi dolan jetonu yeniler. */
export async function POST(istek: Request) {
  if (Number(istek.headers.get("content-length") ?? 0) > 20_000) return hata("invalid_request", "Request is too large");
  const form = new URLSearchParams((await istek.text()).slice(0, 20_000));
  const al = (ad: string) => form.get(ad) ?? "";
  try {
    switch (al("grant_type")) {
      case "authorization_code":
        return ver(await koduCevir({ kod: al("code"), istemciId: al("client_id"), donus: al("redirect_uri"), dogrulayici: al("code_verifier"), kaynak: form.get("resource") }));
      case "refresh_token":
        return ver(await jetonYenile(al("refresh_token"), al("client_id")));
      default:
        return hata("unsupported_grant_type", "Use authorization_code or refresh_token");
    }
  } catch (sorun) {
    // Geçici sorunda "jeton geçersiz" denmez; denirse Claude bağlantıyı düşürür.
    console.error("Jeton verilemedi:", hataMetni(sorun));
    return hata("server_error", "Temporary problem, try again", 503);
  }
}
