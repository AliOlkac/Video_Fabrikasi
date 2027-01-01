import { Client, StreamableHTTPClientTransport, UnauthorizedError, type OAuthClientInformationMixed, type OAuthClientProvider, type OAuthTokens } from "@modelcontextprotocol/client";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, yeniVeritabani } from "./sahte/kurulum";
import { panelSunucusu, type PanelSunucusu } from "./sahte/panel-sunucusu";

/** Claude'un panele girişi: gerçek MCP istemcisi, gerçek HTTP, gerçek OAuth akışı. */

vi.mock("next/server", () => ({ after: (is: unknown) => void Promise.resolve(typeof is === "function" ? (is as () => unknown)() : is).catch(() => {}) }));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: async () => true }));

const J = await import("@/lib/mcp/jetonlar");
const Y = await import("@/lib/mcp/yetki");
const I = await import("@/lib/mcp/istemciler");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let panel: PanelSunucusu;

beforeAll(async () => {
  kapat = await yeniVeritabani();
  dunya = await dunyaKur();
  panel = await panelSunucusu({
    "/mcp": await import("@/app/mcp/route"),
    "/oauth/token": await import("@/app/oauth/token/route"),
    "/oauth/kayit": await import("@/app/oauth/kayit/route"),
    "/.well-known/oauth-protected-resource": await import("@/app/.well-known/oauth-protected-resource/[[...yol]]/route"),
    "/.well-known/oauth-authorization-server": await import("@/app/.well-known/oauth-authorization-server/[[...yol]]/route"),
  });
});
afterAll(async () => {
  await panel.durdur();
  await dunya.durdur();
  await kapat();
});
beforeEach(async () => {
  const db = await veritabani();
  await db.delete(sema.mcpJetonlar);
  await db.delete(sema.mcpKodlar);
  await db.delete(sema.mcpIstemciler);
  await db.delete(sema.sayaclar);
  panel.gunluk.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const mcp = () => `${panel.kok}/mcp`;
const istek = (jeton?: string, ek: Record<string, string> = {}) =>
  fetch(mcp(), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...ek },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

const ispat = () => {
  const dogrulayici = randomBytes(40).toString("base64url");
  return { dogrulayici, meydanOkuma: createHash("sha256").update(dogrulayici).digest("base64url") };
};
const CLAUDE_KIMLIGI = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_DONUSU = "https://claude.ai/api/mcp/auth_callback";

const sorgu = (ek: Record<string, string | string[] | undefined> = {}) => ({
  client_id: CLAUDE_KIMLIGI,
  redirect_uri: CLAUDE_DONUSU,
  response_type: "code",
  code_challenge: ispat().meydanOkuma,
  code_challenge_method: "S256",
  state: "durum-1",
  resource: mcp(),
  ...ek,
});

/** Yöneticinin izin ekranında "İzin ver"e basması */
async function izinEkrani(adres: URL): Promise<URL> {
  const sonuc = await Y.yetkiTalebiniOku(Object.fromEntries(adres.searchParams), panel.kok);
  if (sonuc.tur !== "sor") throw new Error(`İzin sorulmadı: ${JSON.stringify(sonuc)}`);
  return new URL(await Y.izinVer(Y.talebiAc(Y.talebiMuhurle(sonuc.talep))!));
}

async function jetonAl() {
  const { dogrulayici, meydanOkuma } = ispat();
  const donen = await izinEkrani(new URL(`${panel.kok}/oauth/yetkilendir?${new URLSearchParams(sorgu({ code_challenge: meydanOkuma }) as Record<string, string>)}`));
  const kod = donen.searchParams.get("code")!;
  const y = await fetch(`${panel.kok}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "authorization_code", code: kod, client_id: CLAUDE_KIMLIGI, redirect_uri: CLAUDE_DONUSU, code_verifier: dogrulayici, resource: mcp() }),
  });
  expect(y.status).toBe(200);
  return { kod, dogrulayici, ...((await y.json()) as { access_token: string; refresh_token: string; scope: string }) };
}
const yenile = (jeton: string, istemci = CLAUDE_KIMLIGI) =>
  fetch(`${panel.kok}/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: jeton, client_id: istemci }) });

describe("kapı", () => {
  it("anahtarsız istek 401 alır ve nereden izin alınacağını öğrenir", async () => {
    const y = await istek();
    expect(y.status).toBe(401);
    const b = y.headers.get("www-authenticate")!;
    expect(b).toContain(`resource_metadata="${panel.kok}/.well-known/oauth-protected-resource/mcp"`);
    expect(b).toMatch(/^Bearer /);
    for (const yontem of ["GET", "DELETE"]) expect((await fetch(mcp(), { method: yontem })).status).toBe(401);
  });

  it("uydurma, bozuk ya da başka türden anahtar geçmez", async () => {
    const { refresh_token } = await jetonAl();
    for (const j of ["vfe_" + "a".repeat(43), "vfa_x", "Bearer", "' or 1=1 --", refresh_token]) expect((await istek(j)).status, j).toBe(401);
  });

  it("yabancı sitenin sayfasından gelen istek geçerli anahtarla bile geri çevrilir", async () => {
    const { anahtar } = await J.anahtarUret("Deneme");
    expect((await istek(anahtar, { origin: "https://kotu.example" })).status).toBe(403);
    expect((await istek(anahtar, { origin: "https://claude.ai.kotu.example" })).status).toBe(403);
    expect((await istek(anahtar, { origin: "null" })).status).toBe(403);
    expect((await istek(anahtar, { origin: "https://claude.ai" })).status).toBe(200);
    expect((await istek(anahtar)).status).toBe(200);
  });

  it("veritabanına ulaşılamayınca bağlantı düşürülmez, sonra denemesi istenir", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { anahtar } = await J.anahtarUret("Deneme");
    const db = await veritabani();
    vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("connection refused");
    });
    const y = await istek(anahtar);
    expect(y.status).toBe(503);
    expect(y.headers.get("retry-after")).toBe("10");
    expect(y.headers.get("www-authenticate")).toBeNull();
  });

  it("kurulum eksikken 503 döner", async () => {
    const eski = process.env.GIZLI_ANAHTAR;
    delete process.env.GIZLI_ANAHTAR;
    try {
      expect((await istek("vfa_" + "a".repeat(43))).status).toBe(503);
    } finally {
      process.env.GIZLI_ANAHTAR = eski;
    }
  });
});

describe("Claude'un Bağlan yolculuğu", () => {
  /** Claude'un yaptığı gibi kendi kimliğini, kodunu ve jetonunu saklayan istemci */
  class Saglayici implements OAuthClientProvider {
    jeton?: OAuthTokens;
    bilgi?: OAuthClientInformationMixed;
    dogrulayici = "";
    acilan?: URL;
    readonly redirectUrl: string;
    readonly clientMetadataUrl?: string;
    constructor(s: { donus: string; belge?: string }) {
      this.redirectUrl = s.donus;
      if (s.belge) this.clientMetadataUrl = s.belge;
    }
    get clientMetadata() {
      return { redirect_uris: [this.redirectUrl], client_name: "Claude", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };
    }
    state = () => "rastgele-durum";
    clientInformation = () => this.bilgi;
    saveClientInformation = (b: OAuthClientInformationMixed) => void (this.bilgi = b);
    tokens = () => this.jeton;
    saveTokens = (j: OAuthTokens) => void (this.jeton = j);
    redirectToAuthorization = (u: URL) => void (this.acilan = u);
    saveCodeVerifier = (d: string) => void (this.dogrulayici = d);
    codeVerifier = () => this.dogrulayici;
  }

  async function baglan(s: Saglayici) {
    const ilk = new StreamableHTTPClientTransport(new URL(mcp()), { authProvider: s });
    await expect(new Client({ name: "claude-ai", version: "1.0" }).connect(ilk)).rejects.toThrow(UnauthorizedError);
    const donen = await izinEkrani(s.acilan!);
    expect(donen.searchParams.get("state")).toBe("rastgele-durum");
    expect(donen.searchParams.get("iss")).toBe(panel.kok);
    await ilk.finishAuth(donen.searchParams);
    const istemci = new Client({ name: "claude-ai", version: "1.0" });
    await istemci.connect(new StreamableHTTPClientTransport(new URL(mcp()), { authProvider: s }));
    return istemci;
  }

  it("claude.ai: yayımladığı kimlikle girer, izin alır, araçları görür, süre dolunca kendisi yeniler", async () => {
    const s = new Saglayici({ donus: CLAUDE_DONUSU, belge: CLAUDE_KIMLIGI });
    const istemci = await baglan(s);
    expect((await istemci.listTools()).tools).toHaveLength(16);
    expect(s.acilan!.pathname).toBe("/oauth/yetkilendir");
    expect(s.acilan!.searchParams.get("client_id")).toBe(CLAUDE_KIMLIGI);
    expect(panel.gunluk.some((g) => g.yol === "/oauth/kayit")).toBe(false);
    expect(panel.gunluk.every((g) => g.durum < 300 || g.durum === 401 || (g.durum === 405 && g.yontem === "GET"))).toBe(true);

    const db = await veritabani();
    const ilkJeton = s.jeton!.access_token;
    await db.update(sema.mcpJetonlar).set({ erisimBitis: new Date(Date.now() - 1000) });
    const y = await istemci.callTool({ name: "panel_durumu", arguments: {} });
    expect(y.isError ?? false).toBe(false);
    expect(s.jeton!.access_token).not.toBe(ilkJeton);
    await istemci.close();
    expect((await J.claudeBaglantilari())[0]).toMatchObject({ tur: "oauth", istemciAdi: "Claude" });
    const [olay] = await db.select().from(sema.olaylar).where(eq(sema.olaylar.tur, "claude_baglandi")).limit(1);
    expect(olay).toMatchObject({ kim: "yonetici", metin: "Claude panele bağlandı." });
  });

  it("Claude Code: bilgisayardaki değişken kapıya döner", async () => {
    const s = new Saglayici({ donus: "http://localhost:51763/callback", belge: "https://claude.ai/oauth/claude-code-client-metadata" });
    const istemci = await baglan(s);
    expect((await istemci.listTools()).tools).toHaveLength(16);
    await istemci.close();
    expect((await J.claudeBaglantilari())[0]!.istemciAdi).toBe("Claude Code");
  });

  it("kimlik belgesi olmayan istemci kendini kaydedip bağlanır", async () => {
    const s = new Saglayici({ donus: "http://127.0.0.1:6274/oauth/callback" });
    const istemci = await baglan(s);
    expect((await istemci.listTools()).tools).toHaveLength(16);
    await istemci.close();
    expect(panel.gunluk.filter((g) => g.yol === "/oauth/kayit").map((g) => g.durum)).toEqual([201]);
  });
});

describe("izin isteği", () => {
  const oku = (ek: Parameters<typeof sorgu>[0]) => Y.yetkiTalebiniOku(sorgu(ek), panel.kok);

  it("tanınmayan uygulama ya da yabancı dönüş adresi hiçbir yere yönlendirilmez", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const ek of [
      { client_id: undefined },
      { client_id: "ist_yok" },
      { client_id: "http://claude.ai/oauth/mcp-oauth-client-metadata" },
      { client_id: "https://kotu.example/belge" },
      { client_id: "https://claude.ai.kotu.example/belge" },
      { client_id: "__proto__" },
      { client_id: "constructor" },
      { client_id: [CLAUDE_KIMLIGI, "ist_yok"] },
      { redirect_uri: undefined },
      { redirect_uri: "https://kotu.example/geri" },
      { redirect_uri: `${CLAUDE_DONUSU}/../../kotu` },
      { redirect_uri: `${CLAUDE_DONUSU}?x=1` },
      { redirect_uri: "https://claude.ai@kotu.example/api/mcp/auth_callback" },
      { redirect_uri: "http://localhost:5000/callback" },
      { client_id: "https://claude.ai/oauth/claude-code-client-metadata", redirect_uri: "http://localhost:5000/baska" },
      { client_id: "https://claude.ai/oauth/claude-code-client-metadata", redirect_uri: "http://localhost.kotu.example/callback" },
      { client_id: "https://claude.ai/oauth/claude-code-client-metadata", redirect_uri: "https://localhost:5000/callback" },
    ])
      expect((await oku(ek)).tur, JSON.stringify(ek)).toBe("hata");
  });

  it("eksik ya da yanlış istek Claude'a hata koduyla bildirilir", async () => {
    const kod = async (ek: Parameters<typeof sorgu>[0]) => {
      const s = await oku(ek);
      if (s.tur !== "geri") return s.tur;
      const u = new URL(s.adres);
      expect(u.origin + u.pathname).toBe(CLAUDE_DONUSU);
      expect(u.searchParams.get("state")).toBe("durum-1");
      return u.searchParams.get("error");
    };
    expect(await kod({ response_type: "token" })).toBe("unsupported_response_type");
    expect(await kod({ code_challenge: undefined })).toBe("invalid_request");
    expect(await kod({ code_challenge_method: "plain" })).toBe("invalid_request");
    expect(await kod({ code_challenge_method: undefined })).toBe("invalid_request");
    expect(await kod({ resource: "https://baska.example/mcp" })).toBe("invalid_target");
    expect(await kod({ resource: [mcp(), "https://baska.example/mcp"] })).toBe("invalid_target");
    expect(await kod({})).toBe("sor");
    expect(await kod({ resource: undefined })).toBe("sor");
    expect(await kod({ resource: `${mcp()}/` })).toBe("sor");
  });

  it("mühürlü istek değiştirilemez ve 15 dakika sonra geçmez", async () => {
    const s = await oku({});
    if (s.tur !== "sor") throw new Error();
    const muhur = Y.talebiMuhurle(s.talep);
    expect(Y.talebiAc(muhur)).toEqual(s.talep);
    expect(Y.talebiAc(muhur.slice(0, -3) + "AAA")).toBeNull();
    expect(Y.talebiAc("")).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ["Date"] });
    expect(Y.talebiAc(muhur)).toBeNull();
  });

  it("yönetici izin vermezse kod üretilmez", async () => {
    const s = await oku({});
    if (s.tur !== "sor") throw new Error();
    const u = new URL(Y.izinVerme(s.talep));
    expect(u.searchParams.get("error")).toBe("access_denied");
    expect(u.searchParams.has("code")).toBe(false);
    expect(await (await veritabani()).select().from(sema.mcpKodlar)).toHaveLength(0);
  });
});

describe("kod", () => {
  async function kodAl() {
    const { dogrulayici, meydanOkuma } = ispat();
    const s = await Y.yetkiTalebiniOku(sorgu({ code_challenge: meydanOkuma }), panel.kok);
    if (s.tur !== "sor") throw new Error();
    const kod = new URL(await Y.izinVer(s.talep)).searchParams.get("code")!;
    return { grant_type: "authorization_code", code: kod, client_id: CLAUDE_KIMLIGI, redirect_uri: CLAUDE_DONUSU, code_verifier: dogrulayici, resource: mcp() };
  }
  const cevir = (g: Record<string, string>) => fetch(`${panel.kok}/oauth/token`, { method: "POST", body: new URLSearchParams(g) });

  it("yanlış kanıt, uygulama, adres ya da kaynakla işe yaramaz ve bir daha kullanılamaz", async () => {
    for (const bozuk of [
      { code_verifier: "a".repeat(43) },
      { code_verifier: "" },
      { client_id: "https://claude.ai/oauth/claude-code-client-metadata" },
      { redirect_uri: "https://claude.com/api/mcp/auth_callback" },
      { resource: "https://baska.example/mcp" },
    ]) {
      const g = await kodAl();
      const y = await cevir({ ...g, ...bozuk });
      expect(y.status, JSON.stringify(bozuk)).toBe(400);
      expect(await y.json()).toMatchObject({ error: "invalid_grant" });
      expect((await cevir(g)).status, "kod yanmış olmalı").toBe(400);
    }
    expect(await J.claudeBaglantilari()).toHaveLength(0);
  });

  it("bir dakika sonra geçmez", async () => {
    const g = await kodAl();
    await (await veritabani()).update(sema.mcpKodlar).set({ bitis: new Date(Date.now() - 1) });
    expect((await cevir(g)).status).toBe(400);
  });

  it("ikinci kez gelirse o koddan doğan bağlantı da kapanır", async () => {
    const g = await kodAl();
    const { access_token } = (await (await cevir(g)).json()) as { access_token: string };
    expect((await istek(access_token)).status).toBe(200);
    expect((await cevir(g)).status).toBe(400);
    expect((await istek(access_token)).status).toBe(401);
  });

  it("aynı anda iki kez gelirse yalnızca biri jeton alır", async () => {
    const g = await kodAl();
    const durumlar = (await Promise.all([cevir(g), cevir(g), cevir(g)])).map((y) => y.status).sort();
    expect(durumlar).toEqual([200, 400, 400]);
  });

  it("jetonlar ve kod veritabanında açık durmaz", async () => {
    const j = await jetonAl();
    const { anahtar } = await J.anahtarUret("Elle");
    const db = await veritabani();
    const hepsi = JSON.stringify([await db.select().from(sema.mcpJetonlar), await db.select().from(sema.mcpKodlar), await db.select().from(sema.olaylar)]);
    for (const gizli of [j.kod, j.access_token, j.refresh_token, anahtar]) expect(hepsi).not.toContain(gizli.replace(/^vf._/, ""));
  });
});

describe("yenileme", () => {
  it("yeni çift verir; eski erişim jetonu yoldaki istekler için kısa süre geçer", async () => {
    const j = await jetonAl();
    const y = await yenile(j.refresh_token);
    expect(y.status).toBe(200);
    expect(y.headers.get("cache-control")).toBe("no-store");
    const yeni = (await y.json()) as { access_token: string; refresh_token: string; expires_in: number };
    expect(yeni.expires_in).toBe(3600);
    expect(yeni.refresh_token).not.toBe(j.refresh_token);
    expect((await istek(yeni.access_token)).status).toBe(200);
    expect((await istek(j.access_token)).status).toBe(200);
    await (await veritabani()).update(sema.mcpJetonlar).set({ oncekiErisimBitis: new Date(Date.now() - 1) });
    expect((await istek(j.access_token)).status).toBe(401);
    expect((await istek(yeni.access_token)).status).toBe(200);
  });

  it("yanıt yolda kaybolursa aynı jetonla yeniden gelen Claude aynı çifti alır", async () => {
    const j = await jetonAl();
    const [a, b] = await Promise.all([yenile(j.refresh_token), yenile(j.refresh_token)]);
    const [ilk, ikinci] = (await Promise.all([a!.json(), b!.json()])) as { access_token: string; refresh_token: string }[];
    expect(ikinci).toEqual(ilk);
    // Yeni çift hiç kullanılmadıysa saatler sonra bile aynı yanıt gelir.
    await (await veritabani()).update(sema.mcpJetonlar).set({ yenilendi: new Date(Date.now() - 5 * 3_600_000) });
    expect(await (await yenile(j.refresh_token)).json()).toEqual(ilk);
    expect((await istek(ilk!.access_token)).status).toBe(200);
  });

  it("çalınmış eski jeton sonradan kullanılırsa bağlantının tamamı kapanır", async () => {
    const j = await jetonAl();
    const yeni = (await (await yenile(j.refresh_token)).json()) as { access_token: string; refresh_token: string };
    expect((await istek(yeni.access_token)).status).toBe(200);
    const db = await veritabani();
    await db.update(sema.mcpJetonlar).set({ yenilendi: new Date(Date.now() - 5 * 60_000) });
    expect((await yenile(j.refresh_token)).status).toBe(400);
    expect((await istek(yeni.access_token)).status).toBe(401);
    expect((await yenile(yeni.refresh_token)).status).toBe(400);
    const olaylar = await db.select().from(sema.olaylar).where(eq(sema.olaylar.tur, "claude_ayrildi"));
    expect(olaylar.at(-1)!.metin).toContain("Güvenlik için kapatıldı");
  });

  it("başka uygulama yenileyemez, 90 gün kullanılmayan bağlantı biter", async () => {
    const j = await jetonAl();
    expect((await yenile(j.refresh_token, "https://claude.ai/oauth/claude-code-client-metadata")).status).toBe(400);
    await (await veritabani()).update(sema.mcpJetonlar).set({ yenilemeBitis: new Date(Date.now() - 1) });
    expect((await yenile(j.refresh_token)).status).toBe(400);
    expect(await J.claudeBaglantilari()).toHaveLength(0);
  });

  it("geçici sorunda 'geçersiz' denmez", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const j = await jetonAl();
    const db = await veritabani();
    vi.spyOn(db, "update").mockImplementation(() => {
      throw new Error("connection refused");
    });
    const y = await yenile(j.refresh_token);
    expect(y.status).toBe(503);
    expect(await y.json()).toMatchObject({ error: "server_error" });
  });

  it("desteklenmeyen istek", async () => {
    const y = await fetch(`${panel.kok}/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password" }) });
    expect(y.status).toBe(400);
    expect(await y.json()).toMatchObject({ error: "unsupported_grant_type" });
  });
});

describe("bağlantıları yönetme", () => {
  it("elle üretilen anahtar çalışır, kesilince hemen kapanır", async () => {
    const { id, anahtar } = await J.anahtarUret("  Ev   bilgisayarı ");
    expect((await istek(anahtar)).status).toBe(200);
    expect((await J.claudeBaglantilari())[0]).toMatchObject({ id, tur: "anahtar", istemciAdi: "Ev bilgisayarı" });
    expect((await J.claudeBaglantilari())[0]!.sonKullanim).not.toBeNull();
    await J.baglantiyiKes(id);
    expect((await istek(anahtar)).status).toBe(401);
    expect(await J.claudeBaglantilari()).toHaveLength(0);
  });

  it("adsız anahtar olmaz, en fazla 20 anahtar olur", async () => {
    await expect(J.anahtarUret("  ")).rejects.toThrow(/ad ver/);
    for (let i = 0; i < 20; i++) await J.anahtarUret(`Anahtar ${i}`);
    await expect(J.anahtarUret("Fazla")).rejects.toThrow(/En fazla 20/);
  });

  it("bir panel adresi için verilen jeton başka adreste geçmez", async () => {
    const j = await jetonAl();
    expect(await J.jetonCoz(j.access_token, mcp())).not.toBeNull();
    expect(await J.jetonCoz(j.access_token, "https://baska.example/mcp")).toBeNull();
  });
});

describe("kendini kaydetme", () => {
  const kaydet = (govde: unknown) => fetch(`${panel.kok}/oauth/kayit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(govde) });

  it("yalnızca Claude'a ya da bu bilgisayara dönülebilir", async () => {
    for (const u of [
      ["https://kotu.example/geri"],
      [CLAUDE_DONUSU, "https://kotu.example/geri"],
      ["javascript:alert(1)"],
      ["http://127.0.0.1.kotu.example/"],
      ["http://a@localhost/"],
      [],
      "metin",
      undefined,
      [42],
      Array.from({ length: 11 }, () => CLAUDE_DONUSU),
    ])
      expect((await kaydet({ redirect_uris: u })).status, JSON.stringify(u)).toBe(400);
    const y = await kaydet({ redirect_uris: [CLAUDE_DONUSU], client_name: "Claude\u202e<b>" });
    expect(y.status).toBe(201);
    expect(await y.json()).toMatchObject({ client_name: "Claude b", redirect_uris: [CLAUDE_DONUSU], token_endpoint_auth_method: "none" });
    expect((await fetch(`${panel.kok}/oauth/kayit`, { method: "POST", body: "{bozuk" })).status).toBe(400);
  });

  it("büyük gövde, uzunluğunu söylemese de geri çevrilir; uzun dönüş adresi kabul edilmez", async () => {
    const dolgu = new TextEncoder().encode("a".repeat(5_000));
    let kalan = 400;
    const govde = new ReadableStream({ pull: (c) => (kalan-- ? c.enqueue(dolgu) : c.close()) });
    const y = await fetch(`${panel.kok}/oauth/kayit`, { method: "POST", body: govde, duplex: "half" } as RequestInit).catch(() => null);
    if (y) expect(y.status).toBe(413);
    expect((await kaydet({ redirect_uris: [`http://localhost/${"a".repeat(300)}`] })).status).toBe(400);
    expect(await (await veritabani()).$count(sema.mcpIstemciler)).toBe(0);
  });

  it("hiç bağlanmamış kayıtların yalnızca son 500'ü tutulur", async () => {
    const db = await veritabani();
    await db
      .insert(sema.mcpIstemciler)
      .values(Array.from({ length: 510 }, (_, i) => ({ id: `ist_${i}`, ad: "x", yonlendirmeler: [CLAUDE_DONUSU], tur: "kayit" as const, olusturuldu: new Date(Date.now() - (1000 - i) * 1000) })));
    const yeni = ((await (await kaydet({ redirect_uris: [CLAUDE_DONUSU] })).json()) as { client_id: string }).client_id;
    const kalan = (await db.select({ id: sema.mcpIstemciler.id }).from(sema.mcpIstemciler)).map((x) => x.id);
    expect(kalan).toHaveLength(500);
    expect(kalan).toContain(yeni);
    expect(kalan).not.toContain("ist_0");
  });

  it("aynı yerden saatte en çok 30 kayıt", async () => {
    for (let i = 0; i < 30; i++) expect((await kaydet({ redirect_uris: [CLAUDE_DONUSU] })).status).toBe(201);
    expect((await kaydet({ redirect_uris: [CLAUDE_DONUSU] })).status).toBe(429);
  });

  it("dönüş adresi harfi harfine tutar; yalnızca bu bilgisayarda kapı değişebilir", () => {
    expect(I.donusUygunMu(CLAUDE_DONUSU, [CLAUDE_DONUSU])).toBe(true);
    expect(I.donusUygunMu("https://claude.ai:444/api/mcp/auth_callback", [CLAUDE_DONUSU])).toBe(false);
    expect(I.donusUygunMu("http://127.0.0.1:9/a", ["http://127.0.0.1:1/a"])).toBe(true);
    expect(I.donusUygunMu("http://localhost:9/a", ["http://127.0.0.1:1/a"])).toBe(false);
    expect(I.donusUygunMu("http://127.0.0.1:9/a?x=1", ["http://127.0.0.1:1/a"])).toBe(false);
  });
});

describe("tanıtım belgeleri", () => {
  it("Claude'un aradığı bütün adresler yanıt verir", async () => {
    for (const yol of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
      const y = await fetch(panel.kok + yol);
      expect(y.status).toBe(200);
      expect(await y.json()).toMatchObject({ resource: mcp(), authorization_servers: [panel.kok] });
    }
    for (const yol of ["/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/mcp"]) {
      expect(await (await fetch(panel.kok + yol)).json()).toMatchObject({
        issuer: panel.kok,
        authorization_endpoint: `${panel.kok}/oauth/yetkilendir`,
        token_endpoint: `${panel.kok}/oauth/token`,
        registration_endpoint: `${panel.kok}/oauth/kayit`,
        code_challenge_methods_supported: ["S256"],
        client_id_metadata_document_supported: true,
      });
    }
  });
});
