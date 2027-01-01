import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ayarYaz } from "@/lib/ayarlar";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka } from "@/lib/db/sema";
import { markaEkle, markaGuncelle } from "@/lib/markalar";
import { onayKuraliniDegistir } from "@/lib/onay-kurali";
import type { Platform } from "@/lib/platformlar/tipler";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, markaVeHesaplar, sahteMp4, videoKoy, yeniVeritabani } from "./sahte/kurulum";
import { panelSunucusu, type PanelSunucusu } from "./sahte/panel-sunucusu";

/** Claude'un 16 aracı, gerçek MCP istemcisiyle ve gerçek HTTP üzerinden. */

vi.mock("next/server", () => ({ after: (is: unknown) => void Promise.resolve(typeof is === "function" ? (is as () => unknown)() : is).catch(() => {}) }));
const baslat = vi.hoisted(() => vi.fn(async (_p: { id: string; surum: number }, _k?: string) => true));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: baslat }));

let disari: Server;
let sunulan: (yol: string) => { tur?: string; govde: Buffer; bekle?: number };
vi.mock("@/lib/guvenlik/guvenli-indir", async (asil) => {
  const { request } = await import("node:http");
  return {
    ...(await asil<object>()),
    guvenliGet: (adres: string) =>
      new Promise((tamam, ret) => {
        const u = new URL(adres);
        request({ host: "127.0.0.1", port: (disari.address() as AddressInfo).port, path: u.pathname }, (y) => tamam({ durum: y.statusCode, basliklar: y.headers, govde: y, url: u }))
          .on("error", ret)
          .end();
      }),
  };
});

const P = await import("@/lib/paylasimlar");
const { anahtarUret } = await import("@/lib/mcp/jetonlar");
const { TALIMAT } = await import("@/lib/mcp/araclar");

const JPG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AfwD/2Q==",
  "base64",
);

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let panel: PanelSunucusu;
let claude: Client;
let marka: Marka;
let hesap: Record<Platform, Hesap>;

beforeAll(async () => {
  kapat = await yeniVeritabani();
  dunya = await dunyaKur();
  await ayarYaz("saatDilimi", "Europe/Istanbul");
  disari = createServer(async (req, res) => {
    const s = sunulan(req.url!);
    res.writeHead(200, { "content-type": s.tur ?? "video/mp4", "content-length": s.govde.byteLength });
    res.write(s.govde.subarray(0, 100));
    if (s.bekle) await new Promise((r) => setTimeout(r, s.bekle));
    res.end(s.govde.subarray(100));
  });
  await new Promise<void>((r) => disari.listen(0, "127.0.0.1", r));
  panel = await panelSunucusu({ "/mcp": await import("@/app/mcp/route") });
  const { anahtar } = await anahtarUret("Sınama");
  claude = new Client({ name: "claude-ai", version: "1.0" });
  await claude.connect(new StreamableHTTPClientTransport(new URL(`${panel.kok}/mcp`), { requestInit: { headers: { authorization: `Bearer ${anahtar}` } } }));
});
afterAll(async () => {
  await claude.close();
  await panel.durdur();
  disari.closeAllConnections();
  disari.close();
  await dunya.durdur();
  await kapat();
});
beforeEach(async () => {
  const db = await veritabani();
  for (const t of [sema.paylasimlar, sema.videolar, sema.hesaplar, sema.markalar]) await db.delete(t);
  await db.delete(sema.sayaclar);
  dunya.depo.clear();
  ({ marka, hesap } = await markaVeHesaplar("Kıvılcım"));
  baslat.mockClear();
});

async function cagir(ad: string, girdi: Record<string, unknown> = {}) {
  const y = await claude.callTool({ name: ad, arguments: girdi });
  const metin = y.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
  expect(metin, "yanıtta programlama kalıntısı olmamalı").not.toMatch(/undefined|\[object|NaN|Invalid Date|\bnull\b/);
  return { metin, hata: y.isError ?? false, parcalar: y.content };
}
const basarili = async (ad: string, girdi: Record<string, unknown> = {}) => {
  const y = await cagir(ad, girdi);
  expect(y.hata, y.metin).toBe(false);
  return y.metin;
};
const hatali = async (ad: string, girdi: Record<string, unknown> = {}) => {
  const y = await cagir(ad, girdi);
  expect(y.hata, y.metin).toBe(true);
  return y.metin;
};
/** Bir ay sonrası; panel bir yıldan uzağını kabul etmez. */
const GUN = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const ERTESI = new Date(Date.now() + 31 * 86_400_000).toISOString().slice(0, 10);
const no = (metin: string, on: string) => new RegExp(`${on}_\\w+`).exec(metin)![0];

describe("araç listesi", () => {
  it("on altı araç vardır; onaylayan, silen ya da hesap bağlayan araç yoktur", async () => {
    const { tools } = await claude.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "panel_durumu",
      "marka_rehberi",
      "marka_kaydet",
      "video_ekle",
      "video_yukleme_adresi_al",
      "videolari_listele",
      "video_incele",
      "video_guncelle",
      "kapak_ekle",
      "paylasim_hazirla",
      "paylasim_guncelle",
      "paylasimlari_listele",
      "paylasim_durumu",
      "paylasim_iptal",
      "yeniden_dene",
      "istatistikler",
    ]);
    const okur = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    expect(okur).toEqual(["panel_durumu", "marka_rehberi", "videolari_listele", "video_incele", "paylasimlari_listele", "paylasim_durumu", "istatistikler"]);
    expect(tools.filter((t) => t.annotations?.destructiveHint).map((t) => t.name)).toEqual(["paylasim_iptal"]);
  });

  it("açıklamalar kesilmeyecek kadar kısadır", async () => {
    expect(TALIMAT.length).toBeLessThan(4000);
    expect(claude.getInstructions()).toBe(TALIMAT);
    const { tools } = await claude.listTools();
    for (const t of tools) {
      expect(t.name).toMatch(/^[a-z_]{3,40}$/);
      expect(t.description!.length, t.name).toBeLessThan(1024);
      expect(t.inputSchema, t.name).toMatchObject({ type: "object", additionalProperties: false });
    }
    expect(JSON.stringify(tools).length).toBeLessThan(40_000);
  });

  it("bilinmeyen alan sessizce yutulmaz", async () => {
    const v = await videoKoy(dunya);
    const metin = await hatali("paylasim_hazirla", { video: v.id, onayla: true, hedefler: [{ hesap: hesap.facebook.id, aciklama: "x" }] });
    expect(metin).toContain("onayla");
    expect(await (await veritabani()).select().from(sema.paylasimlar)).toHaveLength(0);
  });
});

describe("baştan sona bir gün", () => {
  it("rehberi yazar, videoyu ekler, bakar, paylaşımı hazırlar; yönetici düzeltme ister, düzeltir, onaydan sonra durumu okur", async () => {
    const durum = await basarili("panel_durumu");
    expect(durum).toMatch(/Şu an: .*\(Europe\/Istanbul\)/);
    for (const p of ["youtube", "tiktok", "instagram", "facebook"] as const) expect(durum).toContain(hesap[p].id);
    expect(durum).toContain("yönetici onayıyla yayınlanır");

    await basarili("marka_kaydet", { marka: "kıvılcım", ton: "Esprili", sabit_etiketler: ["kıvılcım"], yasakli_kelimeler: ["bedava"] });
    const rehber = await basarili("marka_rehberi", { marka: marka.id });
    expect(rehber).toMatch(/Ton: Esprili[\s\S]*kullanılacak etiketler: kıvılcım[\s\S]*Metin sınırları[\s\S]*Instagram/);

    sunulan = (yol) => (yol.endsWith(".jpg") ? { govde: JPG, tur: "image/jpeg" } : { govde: sahteMp4({ sureSn: 24, boyut: 400_000 }) });
    const eklendi = await basarili("video_ekle", {
      adres: "https://ornek.com/v.mp4",
      ad: "Bulut fabrikası",
      notlar: "Fabrika bulut üretiyor",
      marka: "Kıvılcım",
      kapak_adresi: "https://ornek.com/k.jpg",
    });
    expect(eklendi).toMatch(/kullanıma hazır[\s\S]*24 saniye, 1080x1920 dikey[\s\S]*YouTube Shorts/);
    const video = no(eklendi, "vid");

    const bak = await cagir("video_incele", { video });
    const resim = bak.parcalar.find((c) => c.type === "image");
    expect(resim).toMatchObject({ type: "image", mimeType: "image/jpeg", data: JPG.toString("base64") });
    expect(bak.metin).toContain("Fabrika bulut üretiyor");

    const hazir = await basarili("paylasim_hazirla", {
      video,
      zaman: `${GUN}T19:30`,
      not: "Akşam saatine koydum",
      hedefler: [
        { hesap: hesap.youtube.id, baslik: "Bulutlar nerede yapılır?", aciklama: "Fabrikaya hoş geldin.", etiketler: ["bulut", "fabrika"] },
        { hesap: hesap.instagram.id, aciklama: "Bulut lazım mı?", etiketler: ["bulut"] },
      ],
    });
    const paylasim = no(hazir, "pay");
    expect(hazir).toContain(`${panel.kok}/paylasimlar/${paylasim}`);
    expect(hazir).toMatch(/onaylanmadan yayınlanmaz/);
    expect(hazir).toMatch(new RegExp(`Yayın zamanı: ${Number(GUN.slice(8))} [^\\n]*19:30`));
    expect(baslat).not.toHaveBeenCalled();
    const p = (await P.paylasimGetir(paylasim))!;
    expect(p).toMatchObject({ durum: "onay_bekliyor", olusturan: "claude", zaman: new Date(`${GUN}T16:30:00Z`), claudeNotu: "Akşam saatine koydum" });

    await P.paylasimGeriGonder(paylasim, p.surum, "Başlık daha kısa olsun");
    expect(await basarili("panel_durumu")).toMatch(/YÖNETİCİ DÜZELTME İSTEDİ[\s\S]*Başlık daha kısa olsun/);
    const okunan = await basarili("paylasim_durumu", { paylasim });
    expect(okunan).toMatch(/Yöneticinin notu: Başlık daha kısa olsun/);
    const surum = Number(/sürüm (\d+)/.exec(okunan)![1]);
    const duzeldi = await basarili("paylasim_guncelle", { paylasim, surum, hedefler: [{ hesap: hesap.youtube.id, baslik: "Bulut fabrikası" }], not: "Kısalttım" });
    expect(duzeldi).toMatch(/onayını bekliyor/);
    const son = (await P.paylasimGetir(paylasim))!;
    expect(son.durum).toBe("onay_bekliyor");
    // Verilmeyen alanlar ve listede olmayan hesap olduğu gibi kalır.
    expect(son.hedefler.find((h) => h.platform === "youtube")).toMatchObject({ baslik: "Bulut fabrikası", aciklama: "Fabrikaya hoş geldin.", etiketler: ["bulut", "fabrika"] });
    expect(son.hedefler.find((h) => h.platform === "instagram")!.aciklama).toBe("Bulut lazım mı?");

    await P.paylasimOnayla(paylasim, son.surum);
    expect(await basarili("paylasim_durumu", { paylasim })).toContain("Onaylandı, saatini bekliyor");
    expect(await basarili("paylasimlari_listele", { gorunum: "planli", baslangic: GUN, bitis: GUN })).toContain(paylasim);
    expect(await basarili("paylasimlari_listele", { baslangic: ERTESI })).toContain("yok");

    // Onaylı paylaşımı değiştirmek yeniden onaya düşürür: onaydan sonra gizlice metin değiştirilemez.
    const onayli = (await P.paylasimGetir(paylasim))!;
    const degisen = await basarili("paylasim_guncelle", { paylasim, surum: onayli.surum, hedefler: [{ hesap: hesap.instagram.id, aciklama: "Başka metin" }] });
    expect(degisen).toMatch(/onayını bekliyor/);
    expect((await P.paylasimGetir(paylasim))!.durum).toBe("onay_bekliyor");
  });

  it("kendi alanındaki dosyayı verilen curl komutuyla yükler", async () => {
    const yanit = await basarili("video_yukleme_adresi_al", { ad: "Kum saati.mp4", boyut_mb: 0.4, marka: "Kıvılcım" });
    const video = no(yanit, "vid");
    expect(await basarili("videolari_listele")).toMatch(/Kum saati.*yükleniyor/);
    const komut = /^curl .*$/m.exec(yanit)![0];
    const klasor = await mkdtemp(join(tmpdir(), "vf-"));
    try {
      const veri = sahteMp4({ sureSn: 12, boyut: 400_000 });
      await writeFile(join(klasor, "v.mp4"), veri);
      const calistir = () => promisify(execFile)("bash", ["-c", komut.replace("DOSYA", join(klasor, "v.mp4"))], { env: { ...process.env, http_proxy: "", HTTP_PROXY: "" } });
      await calistir();
      expect(await basarili("videolari_listele")).toMatch(/Kum saati" \(vid_\w+\): hazır\s+12 saniye/);
      expect(dunya.depo.get((await (await veritabani()).select().from(sema.videolar).where(eq(sema.videolar.id, video)))[0]!.dosyaYolu!)!.veri.equals(veri)).toBe(true);
      await expect(calistir(), "adres ikinci kez kullanılamaz").rejects.toThrow();
    } finally {
      await rm(klasor, { recursive: true });
    }
  });

  it("onay istenmeyen markada paylaşım sıraya girer, Claude'a bu açıkça söylenir", async () => {
    await onayKuraliniDegistir(marka.id, false);
    const v = await videoKoy(dunya);
    expect(await basarili("panel_durumu")).toContain("onay istenmez, saatinde kendiliğinden yayınlanır");
    const yanit = await basarili("paylasim_hazirla", { video: v.id, zaman: `${GUN}T10:00`, hedefler: [{ hesap: hesap.facebook.id, aciklama: "Merhaba" }] });
    expect(yanit).toMatch(/onay istenmediği için onaylandı/);
    expect((await P.paylasimGetir(no(yanit, "pay")))!).toMatchObject({ durum: "onaylandi", onaylayan: "marka_kurali" });
  });

  it("taslağı saklar, sonra onaya gönderir, sonra iptal eder", async () => {
    const v = await videoKoy(dunya);
    const taslak = await basarili("paylasim_hazirla", { video: v.id, taslak: true, hedefler: [{ hesap: hesap.youtube.id }] });
    const paylasim = no(taslak, "pay");
    expect(taslak).toMatch(/Taslak olarak saklandı/);
    expect(await basarili("panel_durumu")).toMatch(/TASLAKLAR/);
    expect(await hatali("paylasim_guncelle", { paylasim, surum: 1, onaya_gonder: true })).toMatch(/[Bb]aşlık/);
    const surum = (await P.paylasimGetir(paylasim))!.surum;
    expect(await basarili("paylasim_guncelle", { paylasim, surum, onaya_gonder: true, hedefler: [{ hesap: hesap.youtube.id, baslik: "Hazır" }] })).toMatch(/onayını bekliyor/);
    expect(await basarili("paylasim_iptal", { paylasim })).toMatch(/iptal edildi/);
    // Aynı isteğin ikinci kez gelmesi sorun değildir.
    expect(await basarili("paylasim_iptal", { paylasim })).toMatch(/iptal edildi/);
  });

  it("video notunu, adını ve kapağını değiştirir", async () => {
    const v = await videoKoy(dunya);
    sunulan = () => ({ govde: JPG, tur: "image/jpeg" });
    expect(await basarili("video_guncelle", { video: v.id, ad: "Yeni ad", notlar: "Uzun not. ".repeat(60) })).toContain("Yeni ad");
    expect(await basarili("kapak_ekle", { video: v.id, adres: "https://ornek.com/k.jpg" })).toContain("Kapak değişti");
    const bak = await cagir("video_incele", { video: v.id });
    expect(bak.metin).toMatch(/Notun tamamı/);
    expect(bak.metin).toMatch(/kapağı var/);
    expect(bak.parcalar.some((c) => c.type === "image")).toBe(true);
  });

  it("kapak da onaylanan şeyin parçasıdır: Claude onaydan sonra gizlice değiştiremez", async () => {
    const v = await videoKoy(dunya);
    sunulan = () => ({ govde: JPG, tur: "image/jpeg" });
    const kapakKoy = { video: v.id, adres: "https://ornek.com/k.jpg" };
    const paylasim = no(await basarili("paylasim_hazirla", { video: v.id, zaman: `${GUN}T10:00`, hedefler: [{ hesap: hesap.instagram.id, aciklama: "a" }] }), "pay");

    // Onay beklerken: yönetici eski kapağa bakıp yenisini onaylamış olmaz.
    expect(await basarili("kapak_ekle", kapakKoy)).not.toMatch(/onay/);
    await expect(P.paylasimOnayla(paylasim, 1)).rejects.toThrow(/değişti/);
    await P.paylasimOnayla(paylasim, 2);

    // Onaydan sonra: onay düşer, eski zamanlayıcının sürümü geçersiz kalır.
    expect(await basarili("kapak_ekle", kapakKoy)).toMatch(/yeniden yöneticinin onayına döndü/);
    expect((await P.paylasimGetir(paylasim))!).toMatchObject({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, surum: 4 });

    // Yayın sürerken: kapak değişmez, yüklenen resim de depoda kalmaz.
    await P.paylasimOnayla(paylasim, 4);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "yayinlaniyor" }).where(eq(sema.hedefler.paylasimId, paylasim));
    const once = [...dunya.depo.keys()].sort();
    expect(await hatali("kapak_ekle", kapakKoy)).toMatch(/şu anda yayınlanıyor/);
    expect([...dunya.depo.keys()].sort()).toEqual(once);
    expect((await P.paylasimGetir(paylasim))!).toMatchObject({ durum: "onaylandi", surum: 5 });

    // Yayın bitince kapak değişebilir; yayınlanmış paylaşım onaya geri dönmez.
    await db.update(sema.hedefler).set({ durum: "yayinda" }).where(eq(sema.hedefler.paylasimId, paylasim));
    expect(await basarili("kapak_ekle", kapakKoy)).not.toMatch(/onay/);
    expect((await P.paylasimGetir(paylasim))!).toMatchObject({ durum: "onaylandi", surum: 5 });
  });

  it("onay istenmeyen markada kapak değişince sıradaki yayın yerinde kalır", async () => {
    await onayKuraliniDegistir(marka.id, false);
    const v = await videoKoy(dunya);
    sunulan = () => ({ govde: JPG, tur: "image/jpeg" });
    const paylasim = no(await basarili("paylasim_hazirla", { video: v.id, zaman: `${GUN}T10:00`, hedefler: [{ hesap: hesap.instagram.id, aciklama: "a" }] }), "pay");
    expect(await basarili("kapak_ekle", { video: v.id, adres: "https://ornek.com/k.jpg" })).not.toMatch(/onayına/);
    expect((await P.paylasimGetir(paylasim))!).toMatchObject({ durum: "onaylandi", onaylayan: "marka_kurali", surum: 1 });
  });

  it("uzun süren indirmeyi beklemeden döner, iş arkada biter", async () => {
    const { araclariKur } = await import("@/lib/mcp/araclar");
    sunulan = () => ({ govde: sahteMp4(), bekle: 400 });
    const araclar: Record<string, (g: unknown, b: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>> = {};
    const arkada: Promise<unknown>[] = [];
    araclariKur({ registerTool: (ad: string, _: unknown, is: never) => void (araclar[ad] = is) } as never, { arkada: (is) => void arkada.push(is), bekleMs: 50 });
    const y = await araclar.video_ekle!({ adres: "https://ornek.com/v.mp4", ad: "Büyük" }, { http: { authInfo: { extra: { ad: "Claude", koken: panel.kok } } } });
    expect(y.content[0]!.text).toMatch(/büyük olduğu için sürüyor/);
    await Promise.all(arkada);
    expect(await basarili("videolari_listele")).toMatch(/Büyük" \(vid_\w+\): hazır/);
  });
});

describe("yanlışlar Claude'un düzeltebileceği biçimde söylenir", () => {
  it("metin hatalarının hepsi birden ve hesabın adıyla gelir", async () => {
    const v = await videoKoy(dunya);
    const metin = await hatali("paylasim_hazirla", {
      video: v.id,
      hedefler: [
        { hesap: hesap.youtube.id, baslik: "x".repeat(130), aciklama: "a" },
        { hesap: hesap.instagram.id, aciklama: "a", etiketler: ["1a", "2a", "3a", "4a", "5a", "6a", "7a"] },
      ],
    });
    expect(metin).toMatch(/YouTube[\s\S]*100/);
    expect(metin).toMatch(/Instagram[\s\S]*5/);
  });

  it("olmayan numara, bozuk saat ve eski sürüm ne yapılacağını söyler", async () => {
    const v = await videoKoy(dunya);
    expect(await hatali("video_incele", { video: "vid_yok" })).toMatch(/videolari_listele/);
    expect(await hatali("paylasim_durumu", { paylasim: "pay_yok" })).toMatch(/paylasimlari_listele/);
    expect(await hatali("marka_rehberi", { marka: "Yok böyle marka" })).toMatch(/Kıvılcım/);
    expect(await hatali("paylasim_hazirla", { video: v.id, zaman: "yarın akşam", hedefler: [{ hesap: hesap.facebook.id, aciklama: "a" }] })).toMatch(/2026-01-24T19:30/);
    expect(await hatali("paylasim_hazirla", { video: v.id, zaman: "2020-01-01T10:00", hedefler: [{ hesap: hesap.facebook.id, aciklama: "a" }] })).toMatch(/geçmiş/i);
    expect(await hatali("paylasim_hazirla", { video: v.id, hedefler: [{ hesap: "hes_yok", aciklama: "a" }] })).toMatch(/hes_yok|hesap/i);
    const yanit = await basarili("paylasim_hazirla", { video: v.id, hedefler: [{ hesap: hesap.facebook.id, aciklama: "a" }] });
    const paylasim = no(yanit, "pay");
    await basarili("paylasim_guncelle", { paylasim, surum: 1, ad: "Bir" });
    expect(await hatali("paylasim_guncelle", { paylasim, surum: 1, ad: "İki" })).toMatch(/paylasim_durumu ile son hâlini/);
    expect(await hatali("yeniden_dene", { paylasim })).toMatch(/yayınlanamayan hesap yok/);
  });

  it("aynı video aynı hesaba ikinci kez ancak açık izinle hazırlanır", async () => {
    const v = await videoKoy(dunya);
    const g = { video: v.id, hedefler: [{ hesap: hesap.facebook.id, aciklama: "a" }] };
    await basarili("paylasim_hazirla", g);
    expect(await hatali("paylasim_hazirla", g)).toMatch(/bekleyen bir paylaşım zaten var/);
    await basarili("paylasim_hazirla", { ...g, tekrar_izni: true });
  });

  it("beklenmeyen hatada iç bilgi sızmaz", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = await veritabani();
    const casus = vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("Failed query: select gizli from tablo params: parola123");
    });
    const { araclariKur } = await import("@/lib/mcp/araclar");
    let is!: (g: unknown, b: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>;
    araclariKur({ registerTool: (ad: string, _: unknown, f: never) => void (ad === "panel_durumu" && (is = f)) } as never, { arkada: () => {} });
    const y = await is({}, { http: { authInfo: { extra: { ad: "Claude", koken: "x" } } } });
    casus.mockRestore();
    expect(y.isError).toBe(true);
    expect(y.content[0]!.text).not.toMatch(/select|parola|gizli|tablo/);
    vi.restoreAllMocks();
  });
});

describe("yayın sonrası", () => {
  async function yayinlanmis(durum: "yayinda" | "hata" | "belirsiz", ek: Partial<typeof sema.hedefler.$inferInsert> = {}) {
    const v = await videoKoy(dunya);
    const yanit = await basarili("paylasim_hazirla", { video: v.id, hedefler: [{ hesap: hesap.youtube.id, baslik: "Bulutlar", aciklama: "a" }] });
    const id = no(yanit, "pay");
    await P.paylasimOnayla(id, 1);
    const db = await veritabani();
    await db
      .update(sema.hedefler)
      .set({ durum, bitti: durum === "yayinda" ? new Date() : null, ...ek })
      .where(eq(sema.hedefler.paylasimId, id));
    baslat.mockClear();
    return id;
  }

  it("yayınlanamayanı nedeniyle gösterir ve yeniden dener", async () => {
    const id = await yayinlanmis("hata", { hata: "YouTube günlük sınırı doldu." });
    expect(await basarili("panel_durumu")).toMatch(/DİKKAT İSTEYEN[\s\S]*günlük sınırı doldu/);
    expect(await basarili("paylasim_durumu", { paylasim: id })).toMatch(/Yayınlanamadı[\s\S]*Neden: YouTube günlük sınırı doldu/);
    expect(await basarili("yeniden_dene", { paylasim: id })).toMatch(/Yeniden deneniyor: YouTube/);
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it("bir hesabın engeli diğerini durdurmaz; hangisinin başladığı, hangisinin neden başlamadığı söylenir", async () => {
    const db = await veritabani();
    const hazirla = async (reddedilen: Platform) => {
      const v = await videoKoy(dunya);
      const id = no(
        await basarili("paylasim_hazirla", {
          video: v.id,
          hedefler: [
            { hesap: hesap.youtube.id, baslik: "B", aciklama: "a" },
            { hesap: hesap.instagram.id, aciklama: "a" },
          ],
        }),
        "pay",
      );
      const p = await P.paylasimOnayla(id, 1);
      for (const h of p.hedefler)
        await db
          .update(sema.hedefler)
          .set({ durum: "hata", hata: "x", hataKodu: h.platform === reddedilen ? "reddedildi" : "gecici" })
          .where(eq(sema.hedefler.id, h.id));
      baslat.mockClear();
      return id;
    };
    for (const [red, saglam] of [
      ["instagram", "YouTube"],
      ["youtube", "Instagram"],
    ] as const) {
      const id = await hazirla(red);
      expect(await basarili("yeniden_dene", { paylasim: id })).toMatch(new RegExp(`Yeniden deneniyor: ${saglam}[\\s\\S]*denenemeyenler:\\n- .*aynı dosya yeniden gönderilmez`));
      expect(baslat).toHaveBeenCalledTimes(1);
      baslat.mockClear();
      await db.update(sema.hedefler).set({ durum: "hata", hataKodu: "reddedildi" }).where(eq(sema.hedefler.paylasimId, id));
      expect(await hatali("yeniden_dene", { paylasim: id })).toMatch(/Hiçbir hesap yeniden denenemedi\.\n- YouTube.*\n- Instagram/);
      expect(baslat).not.toHaveBeenCalled();
    }
  });

  it("videonun yayınlanamadığı ya da yöneticiyi beklediği hesap 'sırada' sayılmaz", async () => {
    await yayinlanmis("hata", { hata: "x" });
    expect(await basarili("videolari_listele")).toMatch(/1 hesapta yayınlanamadı/);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "elle_bekliyor" });
    expect(await basarili("videolari_listele")).toMatch(/1 hesapta yöneticinin elle paylaşmasını/);
    await db.update(sema.hedefler).set({ durum: "bekliyor" });
    expect(await basarili("videolari_listele")).toMatch(/1 hesapta sırada/);
    await db.update(sema.hedefler).set({ durum: "iptal" });
    expect(await basarili("videolari_listele")).toMatch(/henüz paylaşılmadı/);
    await db.update(sema.hedefler).set({ adim: { gitti: true } });
    expect(await basarili("videolari_listele")).toMatch(/gönderildikten sonra vazgeçildi, orada yayınlanmış olabilir/);
  });

  it("platform yanıt vermediyse eski sayıya yeni demez", async () => {
    await yayinlanmis("yayinda", { istatistik: { izlenme: 7, alindi: "2026-12-20T09:00:00Z" }, istatistikZamani: new Date() });
    expect(await basarili("istatistikler")).toMatch(/Sayılar en son .*20 Aralık/);
  });

  it("okunamayan izlenmeye sıfır demez, sayıları hesabın bugünkü markasına yazar", async () => {
    await yayinlanmis("yayinda", { istatistik: { begeni: 120, yorum: 4 }, istatistikZamani: new Date() });
    const s = await basarili("istatistikler");
    expect(s).toMatch(/\| 1 \| - \| 120 \| 4/);
    expect(s).toMatch(/1 yayının sayılarından en az biri bilinmiyor.*sıfır demek değildir/);
    const diger = await markaEkle({ ad: "Diğer" });
    await (await veritabani()).update(sema.hesaplar).set({ markaId: diger.id }).where(eq(sema.hesaplar.id, hesap.youtube.id));
    expect(await basarili("istatistikler", { marka: "Diğer" })).toMatch(/1 yayın/);
    expect(await basarili("istatistikler", { marka: "Kıvılcım" })).toMatch(/yayınlanmış video yok/);
  });

  it("çıkıp çıkmadığı belli olmayanı Claude yeniden deneyemez", async () => {
    const id = await yayinlanmis("belirsiz");
    expect(await hatali("yeniden_dene", { paylasim: id })).toMatch(/İki kez yayınlanmaması için yönetici/);
    expect(baslat).not.toHaveBeenCalled();
  });

  it("platformun kendi sözlerini ve yayındaki uyarıyı da gösterir", async () => {
    const id = await yayinlanmis("hata", { hata: "Video kabul edilmedi.", hataTeknik: "unsupported codec" });
    expect(await basarili("paylasim_durumu", { paylasim: id })).toMatch(/Platformun yanıtı \(bilgi amaçlı\): unsupported codec/);
    await yayinlanmis("yayinda", { uyari: "Video gizli yüklendi." });
    expect(await basarili("panel_durumu")).toMatch(/DİKKAT İSTEYEN[\s\S]*Yayında\. Video gizli yüklendi\./);
  });

  it("geçmiş bir ayı tarihle sorar; tek bir video bile toplam dışında kalmaz", async () => {
    const db = await veritabani();
    const v = await videoKoy(dunya);
    const gun = (g: number) => new Date(Date.UTC(2026, 10, g, 12));
    await db.insert(sema.paylasimlar).values(
      Array.from({ length: 350 }, (_, i) => ({
        id: `pay_g${i}`,
        videoId: v.id,
        markaId: marka.id,
        durum: "onaylandi" as const,
        olusturan: "claude" as const,
        ad: `Kasım ${i}`,
        zaman: gun(1 + (i % 30)),
      })),
    );
    await db.insert(sema.hedefler).values(
      Array.from({ length: 350 }, (_, i) => ({
        id: `hdf_g${i}`,
        paylasimId: `pay_g${i}`,
        hesapId: hesap.youtube.id,
        platform: "youtube" as const,
        baslik: `Kasım ${i}`,
        durum: "yayinda" as const,
        bitti: gun(1 + (i % 30)),
        istatistik: { izlenme: i + 1 },
        istatistikZamani: gun(30),
      })),
    );
    await yayinlanmis("yayinda", { baslik: "Bugünkü", istatistik: { izlenme: 9 }, istatistikZamani: new Date() });
    const kasim = await basarili("istatistikler", { baslangic: "2026-11-01", bitis: "2026-11-30" });
    expect(kasim).toMatch(/350 yayın/);
    expect(kasim).toMatch(/Deneme youtube \| 350 \| 61\.425 \| - \| -/);
    expect(kasim).toMatch(/350 yayından ilk 40/);
    expect(kasim).toMatch(/Sayılar en son 30 Kasım/);
    expect(kasim).not.toMatch(/Bugünkü/);
    expect(await hatali("istatistikler", { gun: 7, baslangic: "2026-11-01" })).toMatch(/birini seç/);
    expect(await hatali("istatistikler", { baslangic: "2026-11-05", bitis: "2026-11-01" })).toMatch(/önce olmalı/);
    // Rehberdeki örnekler en yenilerden değil, bütün geçmişten seçilir.
    expect(await basarili("marka_rehberi", { marka: marka.id })).toMatch(/en çok izlenenler\n- YouTube, 350 izlenme: Kasım 349/);
  });

  it("hesap adıyla da süzülür; tanınmayan hesap ya da video sessizce boş dönmez", async () => {
    const id = await yayinlanmis("yayinda", { istatistik: { izlenme: 5 }, istatistikZamani: new Date() });
    for (const ad of ["YouTube", "youtube", hesap.youtube.ad, hesap.youtube.id]) expect(await basarili("istatistikler", { hesap: ad }), ad).toMatch(/1 yayın/);
    expect(await basarili("paylasimlari_listele", { hesap: "YouTube" })).toContain(id);
    for (const arac of ["istatistikler", "paylasimlari_listele"]) expect(await hatali(arac, { hesap: "Twitter" })).toMatch(/bir hesap yok[\s\S]*hes_/);
    expect(await hatali("paylasimlari_listele", { video: "vid_yok" })).toMatch(/bir video yok/);
    await hesapKoy("youtube", { hariciKimlik: "UCiki", ad: "İkinci kanal" });
    expect(await hatali("istatistikler", { hesap: "YouTube" })).toMatch(/birden çok hesaba uyuyor[\s\S]*İkinci kanal/);
  });

  it("istatistikleri toplar, en çok izleneni öne alır, rehberde örnek gösterir", async () => {
    const az = await yayinlanmis("yayinda", { baslik: "Az izlenen", baglanti: "https://youtu.be/1", istatistik: { izlenme: 120, begeni: 3, yorum: 0 }, istatistikZamani: new Date() });
    const cok = await yayinlanmis("yayinda", { baslik: "Çok izlenen", baglanti: "https://youtu.be/2", istatistik: { izlenme: 15_400, begeni: 900, yorum: 40 }, istatistikZamani: new Date() });
    const metin = await basarili("istatistikler", { gun: 7 });
    expect(metin).toMatch(/2 yayın/);
    expect(metin).toMatch(/Deneme youtube \| 2 \| 15\.520 \| 903 \| 40/);
    expect(metin.indexOf(cok)).toBeLessThan(metin.indexOf(az));
    expect(await basarili("marka_rehberi", { marka: "Kıvılcım" })).toMatch(/en çok izlenenler[\s\S]*15\.400 izlenme: Çok izlenen/);
    expect(await basarili("istatistikler", { hesap: hesap.facebook.id })).toMatch(/yayınlanmış video yok/);
  });
});

describe("marka, dil ve hesap adı", () => {
  it("var olan markanın adı değişmez, dil koda çevrilir", async () => {
    expect(await hatali("marka_kaydet", { marka: "Kıvılcım", ad: "Bilim Kutusu" })).toMatch(/yalnızca yönetici/);
    expect(await basarili("marka_kaydet", { marka: "Kıvılcım", ad: "Kıvılcım", dil: "en-US" })).toMatch(/Dil: en$/m);
    expect(await basarili("marka_kaydet", { marka: "Kıvılcım", dil: "Türkçe" })).toMatch(/Dil: tr$/m);
    expect(await basarili("marka_kaydet", { marka: "Kıvılcım", dil: "İngilizce" })).toMatch(/Dil: en$/m);
    expect(await hatali("marka_kaydet", { marka: "Kıvılcım", dil: "klingonca" })).toMatch(/dil olarak anlaşılmadı/);
    const v = await videoKoy(dunya);
    const h = { hesap: "YouTube", baslik: "Title", aciklama: "a" };
    const yanit = await basarili("paylasim_hazirla", { video: v.id, hedefler: [h] });
    expect(yanit).toMatch(/dili en/);
    expect(await basarili("paylasim_guncelle", { paylasim: no(yanit, "pay"), surum: 1, hedefler: [{ ...h, ayarlar: { dil: "German" } }] })).toMatch(/dili de/);
    expect(await hatali("paylasim_guncelle", { paylasim: no(yanit, "pay"), surum: 2, cikar: ["Facebok"] })).toMatch(/bir hesap yok/);
  });
});

describe("boş ve kalabalık panel", () => {
  it("hiçbir şey yokken yol gösterir", async () => {
    const db = await veritabani();
    await db.delete(sema.hesaplar);
    await db.delete(sema.markalar);
    expect(await basarili("panel_durumu")).toMatch(/Henüz hesap yok[\s\S]*\/hesaplar/);
    expect(await basarili("marka_rehberi")).toMatch(/Henüz marka yok/);
    expect(await basarili("videolari_listele")).toMatch(/bulunamadı/);
    expect(await basarili("paylasimlari_listele")).toMatch(/yok/);
    expect(await basarili("istatistikler")).toMatch(/yok/);
    const yeni = await basarili("marka_kaydet", { ad: "Yeni kanal", tanitim: "Çizgi film" });
    expect(yeni).toMatch(/Marka eklendi: Yeni kanal/);
    expect(await hatali("marka_kaydet", { ad: "yeni kanal" })).toMatch(/var/);
    expect((await db.select().from(sema.markalar))[0]!.onayGerekli).toBe(true);
  });

  it("markası seçilmemiş ve izni düşmüş hesabı ayrı söyler", async () => {
    await hesapKoy("facebook", { hariciKimlik: "777", ad: "Sahipsiz sayfa" });
    const db = await veritabani();
    await db.update(sema.hesaplar).set({ durum: "yeniden_bagla" }).where(eq(sema.hesaplar.id, hesap.youtube.id));
    const metin = await basarili("panel_durumu");
    expect(metin).toMatch(/Markası seçilmemiş hesaplar[\s\S]*Sahipsiz sayfa/);
    expect(metin).toMatch(/İZNİ DÜŞMÜŞ/);
    expect(metin).toMatch(new RegExp(`yeniden bağlamalı: ${panel.kok}/hesaplar/${hesap.youtube.id}`));
  });

  it("kalabalık panelde yanıtlar Claude'un sınırlarına sığar", { timeout: 60_000 }, async () => {
    const db = await veritabani();
    const uzun = "Uzun bir açıklama cümlesi. ".repeat(75).slice(0, 2000);
    for (let i = 0; i < 9; i++) await markaEkle({ ad: `Marka ${i}`, rehber: { tanitim: uzun, kurallar: uzun } });
    await markaGuncelle(marka.id, { rehber: { tanitim: uzun, kurallar: uzun } });
    const v = await videoKoy(dunya);
    await db.insert(sema.videolar).values(
      Array.from({ length: 120 }, (_, i) => ({
        id: `vid_k${i}`,
        ad: `Video ${i} ${"ad ".repeat(30)}`,
        notlar: uzun,
        durum: "hazir" as const,
        kaynak: "claude" as const,
        tur: "video/mp4",
        dosyaUrl: v.dosyaUrl,
        boyut: 10_000_000,
        sureSn: 30,
        genislik: 1080,
        yukseklik: 1920,
      })),
    );
    await db.insert(sema.paylasimlar).values(
      Array.from({ length: 200 }, (_, i) => ({
        id: `pay_k${i}`,
        videoId: `vid_k${i % 120}`,
        durum: "onay_bekliyor" as const,
        olusturan: "claude" as const,
        ad: `Paylaşım ${i}`,
        zaman: new Date(Date.now() + i * 3_600_000),
      })),
    );
    await db
      .insert(sema.hedefler)
      .values(
        Array.from({ length: 200 }, (_, i) =>
          (["youtube", "tiktok", "instagram", "facebook"] as const).map((p) => ({ id: `hdf_${p}${i}`, paylasimId: `pay_k${i}`, hesapId: hesap[p].id, platform: p, baslik: "Başlık", aciklama: uzun })),
        ).flat(),
      );
    for (const [ad, g] of [
      ["panel_durumu", {}],
      ["marka_rehberi", {}],
      ["videolari_listele", {}],
      ["paylasimlari_listele", {}],
      ["paylasim_durumu", { paylasim: "pay_k1" }],
    ] as const) {
      const bas = Date.now();
      const metin = await basarili(ad, g);
      // Claude Code bir yanıtta 25.000 birimden fazlasını kesiyor; Türkçede bir birim en az iki harf.
      expect(metin.length, ad).toBeLessThan(50_000);
      expect(Date.now() - bas, ad).toBeLessThan(5_000);
    }
    expect(await basarili("panel_durumu")).toMatch(/ONAY BEKLEYEN \(200; ilk 25 tanesi/);
    expect(await basarili("videolari_listele")).toMatch(/sayfa 1\/7/);
    expect(await basarili("videolari_listele", { sayfa: 7 })).toMatch(/sayfa 7\/7/);
    expect(await basarili("videolari_listele", { sayfa: 8 })).toMatch(/Bu sayfada video yok/);
    expect(await basarili("paylasimlari_listele")).toMatch(/Devamı var: sayfa 2/);
  });
});
