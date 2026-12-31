import { metadataCorsOptionsRequestHandler } from "mcp-handler";
import { istekKoku } from "@/lib/mcp/adres";
import { KAPSAM } from "@/lib/mcp/jetonlar";

/** İzin kapısının tanımı (RFC 8414). Claude buradaki adresleri kullanır. */
export function GET(istek: Request) {
  const koken = istekKoku(istek);
  return Response.json(
    {
      issuer: koken,
      authorization_endpoint: `${koken}/oauth/yetkilendir`,
      token_endpoint: `${koken}/oauth/token`,
      registration_endpoint: `${koken}/oauth/kayit`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: [KAPSAM, "offline_access"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
