import { generateProtectedResourceMetadata, metadataCorsOptionsRequestHandler } from "mcp-handler";
import { istekKoku, mcpAdresi } from "@/lib/mcp/adres";
import { KAPSAM } from "@/lib/mcp/jetonlar";

/** Claude'a "bu panele nereden izin alınır" sorusunun yanıtı (RFC 9728). */
export function GET(istek: Request) {
  const koken = istekKoku(istek);
  return Response.json(
    generateProtectedResourceMetadata({
      authServerUrls: [koken],
      resourceUrl: mcpAdresi(koken),
      additionalMetadata: { scopes_supported: [KAPSAM], bearer_methods_supported: ["header"], resource_name: "Video Fabrikası" },
    }),
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
