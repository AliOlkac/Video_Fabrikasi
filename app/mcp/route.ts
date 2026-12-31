import { bearerAuthChallengeResponse, OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { after } from "next/server";
import { hataMetni } from "@/lib/hata";
import { istekKoku, kaynakSiteUygunMu, mcpAdresi } from "@/lib/mcp/adres";
import { araclariKur, TALIMAT } from "@/lib/mcp/araclar";
import { jetonCoz, KAPSAM, type JetonSahibi } from "@/lib/mcp/jetonlar";
import { ortamEksikleri } from "@/lib/ortam";
import { supur } from "@/lib/yayin/supur";

/** Claude'un panele bağlandığı kapı. Geçerli bir erişim jetonu olmayan hiçbir istek içeri girmez. */
export const maxDuration = 300;

const isle = createMcpHandler((server) => araclariKur(server, { arkada: (is) => after(() => is) }), {
  serverInfo: { name: "video-fabrikasi", version: "1.0.0" },
  instructions: TALIMAT,
  capabilities: { tools: { listChanged: false } },
  maxSubscriptions: 0,
  telemetry: false,
});

async function karsila(istek: Request & { auth?: AuthInfo }): Promise<Response> {
  const koken = istekKoku(istek);
  if (!kaynakSiteUygunMu(istek.headers.get("origin"), koken)) return new Response("Bu siteden bağlanılamaz.", { status: 403 });
  if (ortamEksikleri().length) return new Response("Panelin kurulumu tamamlanmamış.", { status: 503 });

  const jeton = /^Bearer +(\S+)$/i.exec(istek.headers.get("authorization") ?? "")?.[1];
  let sahip: JetonSahibi | null;
  try {
    sahip = jeton ? await jetonCoz(jeton, mcpAdresi(koken)) : null;
  } catch (hata) {
    // Veritabanına ulaşılamıyorsa "jeton geçersiz" denmez; denirse Claude bağlantıyı düşürür.
    console.error("Jeton denetlenemedi:", hataMetni(hata));
    return new Response("Panel şu anda yanıt veremiyor, biraz sonra yeniden dene.", { status: 503, headers: { "Retry-After": "10" } });
  }
  if (!jeton || !sahip) {
    return bearerAuthChallengeResponse(new OAuthError(OAuthErrorCode.InvalidToken, jeton ? "The access token is invalid or expired" : "Sign in is required"), {
      resourceMetadataUrl: `${koken}/.well-known/oauth-protected-resource/mcp`,
      requiredScopes: [KAPSAM],
    });
  }
  istek.auth = {
    token: jeton,
    clientId: sahip.istemciId,
    scopes: sahip.kapsamlar,
    ...(sahip.bitis ? { expiresAt: Math.floor(sahip.bitis.getTime() / 1000) } : {}),
    extra: { ad: sahip.ad, koken },
  };
  // Claude çalışırken zamanlayıcılar ve yarım kalan yayınlar da gözden geçirilir.
  after(() => supur().catch((hata) => console.error("Kontrol turu başlamadı:", hataMetni(hata))));
  return isle(istek);
}

export { karsila as DELETE, karsila as GET, karsila as POST };
