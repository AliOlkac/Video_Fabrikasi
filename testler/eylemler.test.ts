import { globSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ayarOku, ayarYaz } from "@/lib/ayarlar";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka } from "@/lib/db/sema";
import type { EylemSonucu } from "@/lib/eylem";
import { OTURUM_CEREZI, oturumUret } from "@/lib/guvenlik/oturum";
import type { Platform } from "@/lib/platformlar/tipler";
import { yerelGirdi } from "@/lib/zaman";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, markaVeHesaplar, uygulamalariKur, videoKoy, yeniVeritabani } from "./sahte/kurulum";
import { form, istek } from "./sahte/next";

/** Paneldeki düğmelerin arkasındaki sunucu işlemleri: kim yapabilir, ne olur, hata nasıl söylenir. */

const baslat = vi.hoisted(() => vi.fn(async (_p: { id: string; surum: number }, _k?: string) => true));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: baslat }));

const giris = await import("@/app/giris/eylem");
const paylasim = await import("@/app/(panel)/paylasimlar/eylemler");
const video = await import("@/app/(panel)/videolar/eylemler");
const hesaplar = await import("@/app/(panel)/hesaplar/eylemler");
const kurulum = await import("@/app/(panel)/kurulum/eylemler");
const ayarlar = await import("@/app/(panel)/ayarlar/eylemler");
const claude = await import("@/app/(panel)/claude/eylemler");
const ariza = await import("@/app/(panel)/ariza");
const izin = await import("@/app/oauth/yetkilendir/eylem");
const P = await import("@/lib/paylasimlar");
const { uygulamaDurumlari } = await import("@/lib/uygulamalar");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let marka: Marka;
let hesap: Record<Platform, Hesap>;

const girisli = () => istek.cerezler.set(OTURUM_CEREZI, { deger: oturumUret().deger });

beforeAll(async () => {
  kapat = await yeniVeritabani();
  dunya = await dunyaKur();
});
afterAll(async () => {
  await dunya.durdur();
  await kapat();
});
beforeEach(async () => {
  const db = await veritabani();
  for (const t of [sema.paylasimlar, sema.videolar, sema.hesaplar, sema.markalar, sema.uygulamalar, sema.sayaclar, sema.ayarlar]) await db.delete(t);
  dunya.depo.clear();
  ({ marka, hesap } = await markaVeHesaplar("Kıvılcım"));
  istek.cerezler.clear();
  istek.basliklar = { host: "panel.example.com", "x-forwarded-proto": "https", "x-forwarded-for": "1.2.3.4" };
  girisli();
  baslat.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

const oldu = async (s: Promise<EylemSonucu>) => {
  const y = await s;
  expect(y.tamam, `${y.mesaj} ${y.ayrintilar.join(" ")}`).toBe(true);
  return y;
};
const olmadi = async (s: Promise<EylemSonucu>) => {
  const y = await s;
  expect(y.tamam, y.mesaj).toBe(false);
  return `${y.mesaj} ${y.ayrintilar.join(" ")}`;
};

describe("oturum", () => {
  it("giriş yapmamış ya da çerezi uyduran biri hiçbir işlemi çalıştıramaz", async () => {
    const moduller: Record<string, unknown>[] = [paylasim, video, hesaplar, kurulum, ayarlar, claude, izin, ariza];
    const islemler = moduller.flatMap((m) => Object.entries(m).filter(([, f]) => typeof f === "function")) as [string, (g: unknown) => Promise<unknown>][];
    expect(islemler.length).toBeGreaterThan(30);
    for (const cerez of [undefined, "9999999999.aaaa.bbbb", ""]) {
      istek.cerezler.clear();
      if (cerez !== undefined) istek.cerezler.set(OTURUM_CEREZI, { deger: cerez });
      for (const [ad, f] of islemler) await expect(f(form({ id: marka.id })), ad).rejects.toThrow("yönlendi: /giris");
    }
    expect(await (await veritabani()).select().from(sema.markalar)).toHaveLength(1);
  });

  it("bütün sunucu işlemi dosyaları yukarıda denenmiştir", () => {
    const dosyalar = globSync("app/**/*.ts").filter((d) => readFileSync(d, "utf8").startsWith('"use server"'));
    expect(dosyalar.sort()).toEqual(
      [
        "app/(panel)/ariza.ts",
        "app/(panel)/ayarlar/eylemler.ts",
        "app/(panel)/claude/eylemler.ts",
        "app/(panel)/hesaplar/eylemler.ts",
        "app/(panel)/kurulum/eylemler.ts",
        "app/(panel)/paylasimlar/eylemler.ts",
        "app/(panel)/videolar/eylemler.ts",
        "app/giris/eylem.ts",
        "app/oauth/yetkilendir/eylem.ts",
      ].sort(),
    );
  });

  it("her panel sayfası ilk satırında oturuma bakar", () => {
    const sayfalar = [...globSync("app/(panel)/**/page.tsx"), "app/oauth/yetkilendir/page.tsx"];
    expect(sayfalar.length).toBeGreaterThan(15);
    for (const d of sayfalar) {
      const govde = /export default async function \w+\([^]*?\) \{\n([^\n]*)/.exec(readFileSync(d, "utf8"));
      expect(govde?.[1]?.trim(), d).toBe("await yoneticiGerekli();");
    }
    for (const d of globSync("app/(panel)/**/route.ts")) expect(readFileSync(d, "utf8"), d).toContain("if (!(await yoneticiMi()))");
  });

  it("kapıdaki süzgeç yalnızca herkese açık yerleri serbest bırakır", async () => {
    const { proxy, config } = await import("@/proxy");
    const kapali = (yol: string) => new RegExp(`^${config.matcher[0]!}$`).test(yol);
    for (const y of [
      "/giris",
      "/gizlilik",
      "/kosullar",
      "/veri-silme",
      "/mcp",
      "/oauth/token",
      "/oauth/kayit",
      "/api/supur",
      "/.well-known/oauth-protected-resource/mcp",
      "/_next/static/a.js",
      "/tiktokAbc123.txt",
      "/ikon.svg",
    ])
      expect(kapali(y), y).toBe(false);
    for (const y of ["/", "/videolar", "/hesaplar/hes_1", "/oauth/yetkilendir", "/baglan/youtube", "/baglan/youtube/donus", "/giris/x", "/mcpx", "/ayarlar", "/gizlilik/x"])
      expect(kapali(y), y).toBe(true);
    const git = (yol: string, cerez?: string) => proxy(new NextRequest(`https://panel.example.com${yol}`, cerez ? { headers: { cookie: `${OTURUM_CEREZI}=${cerez}` } } : {})).headers.get("location");
    expect(git("/videolar?ara=a b")).toBe("https://panel.example.com/giris?sonra=%2Fvideolar%3Fara%3Da%2520b");
    expect(git("/")).toBe("https://panel.example.com/giris");
    expect(git("/videolar", "1.2.3")).toContain("/giris");
    expect(git("/videolar", oturumUret().deger)).toBeNull();
  });
});

describe("giriş", () => {
  beforeEach(() => istek.cerezler.clear());

  it("doğru şifreyle oturum açar, istenen sayfaya döner, panelin adresini saklar", async () => {
    await expect(giris.girisYap(form({ sifre: "deneme-sifresi-1", sonra: "/oauth/yetkilendir?client_id=x" }))).rejects.toThrow("yönlendi: /oauth/yetkilendir?client_id=x");
    expect(istek.cerezler.get(OTURUM_CEREZI)!.secenekler).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(await ayarOku("panelAdresi")).toBe("https://panel.example.com");
  });

  it("başka siteye yönlendirmez", async () => {
    for (const sonra of ["https://kotu.example", "//kotu.example", "/\\kotu.example", "javascript:alert(1)", "/\n/kotu.example", ""]) {
      await expect(giris.girisYap(form({ sifre: "deneme-sifresi-1", sonra })), sonra).rejects.toThrow(/^yönlendi: \/$/);
    }
  });

  it("Vercel'in kuruluma özel adresiyle girilse de kalıcı adresi saklar", async () => {
    istek.basliklar.host = "panel-abc123-ali.vercel.app";
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "panel.vercel.app");
    await expect(giris.girisYap(form({ sifre: "deneme-sifresi-1" }))).rejects.toThrow("yönlendi");
    expect(await ayarOku("panelAdresi")).toBe("https://panel.vercel.app");
  });

  it("on yanlış denemeden sonra doğru şifre de beklemek zorundadır, başka yerden giriş etkilenmez", async () => {
    for (let i = 0; i < 10; i++) expect(await olmadi(giris.girisYap(form({ sifre: "yanlis" })))).toMatch(/Şifre yanlış/);
    expect(await olmadi(giris.girisYap(form({ sifre: "deneme-sifresi-1" })))).toMatch(/Çok fazla deneme/);
    expect(istek.cerezler.size).toBe(0);
    istek.basliklar["x-forwarded-for"] = "5.6.7.8";
    await expect(giris.girisYap(form({ sifre: "deneme-sifresi-1" }))).rejects.toThrow("yönlendi: /");
  });

  it("yabancılar çok yerden deneyince sahibinin hakkı azalır ama kapı kapanmaz", async () => {
    for (let i = 0; i < 300; i++) {
      istek.basliklar["x-forwarded-for"] = `9.9.${Math.floor(i / 10)}.1`;
      await giris.girisYap(form({ sifre: "yanlis" }));
    }
    istek.basliklar["x-forwarded-for"] = "5.6.7.8";
    for (let i = 0; i < 2; i++) expect(await olmadi(giris.girisYap(form({ sifre: "yanlis" })))).toMatch(/Şifre yanlış/);
    await expect(giris.girisYap(form({ sifre: "deneme-sifresi-1" }))).rejects.toThrow("yönlendi: /");
    istek.cerezler.clear();
    istek.basliklar["x-forwarded-for"] = "6.6.6.6";
    for (let i = 0; i < 3; i++) await olmadi(giris.girisYap(form({ sifre: "yanlis" })));
    expect(await olmadi(giris.girisYap(form({ sifre: "deneme-sifresi-1" })))).toMatch(/Çok fazla deneme/);
  });

  it("çıkış çerezi siler", async () => {
    girisli();
    await giris.cikisYap();
    expect(istek.cerezler.size).toBe(0);
  });
});

describe("paylaşım formu", () => {
  const veri = (y: Record<string, unknown>) => JSON.stringify({ zaman: "", tekrarIzni: false, ...y });
  const hedef = (platform: Platform, ek = {}) => ({ hesapId: hesap[platform].id, baslik: platform === "youtube" ? "Başlık" : "", aciklama: "Metin", etiketler: [], ayarlar: {}, ...ek });
  const yarin = () => new Date(Date.now() + 27 * 3_600_000).toISOString().slice(0, 16);

  it("onayla: kaydeder, onaylar, yayını başlatır", async () => {
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, hedefler: [hedef("youtube"), hedef("facebook")] }) })));
    expect(y.mesaj).toBe('"Başlık" onaylandı, yayın başlıyor.');
    const p = (await P.paylasimGetir(y.git!.split("/").at(-1)!))!;
    expect(p).toMatchObject({ durum: "onaylandi", olusturan: "panel", ad: "Başlık", onaylayan: "yonetici" });
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it("ileri saat İstanbul saatiyle okunur ve cümlede geçer", async () => {
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, zaman: yarin(), hedefler: [hedef("facebook")] }) })));
    expect(y.mesaj).toMatch(/^"Deneme videosu" onaylandı, (yarın|\d+ ).*'\w+ yayınlanacak\.$/);
    const p = (await P.paylasimGetir(y.git!.split("/").at(-1)!))!;
    expect(p.zaman!.toISOString().slice(0, 16)).toBe(new Date(Date.parse(`${yarin()}Z`) - 3 * 3_600_000).toISOString().slice(0, 16));
  });

  it("taslak eksik metinle de saklanır", async () => {
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "taslak", veri: veri({ videoId: v.id, hedefler: [hedef("youtube", { baslik: "" })] }) })));
    expect(y.mesaj).toBe("Taslak kaydedildi.");
    expect(await olmadi(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, hedefler: [hedef("youtube", { baslik: "" })] }) })))).toMatch(/başlık/i);
  });

  it("hiçbir şey değişmeden kaydedilirse yayınlanamamış hesap kendiliğinden yeniden denenmez", async () => {
    const v = await videoKoy(dunya);
    const ilk = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, hedefler: [hedef("facebook")] }) })));
    const id = ilk.git!.split("/").at(-1)!;
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "hata", hata: "Olmadı" });
    baslat.mockClear();
    const p = (await P.paylasimGetir(id))!;
    // Form, onaylanan paylaşımın geçmişte kalan saatini olduğu gibi geri gönderir.
    const zaman = yerelGirdi(p.zaman!, "Europe/Istanbul");
    await oldu(paylasim.paylasimKaydet(form({ is: "kaydet", veri: veri({ id, surum: p.surum, videoId: v.id, zaman, hedefler: [hedef("facebook")] }) })));
    expect((await P.paylasimGetir(id))!).toMatchObject({ surum: p.surum, hedefler: [{ durum: "hata" }] });
    expect(baslat).not.toHaveBeenCalled();
    // Metin düzeltilirse yeniden denenir.
    await oldu(paylasim.paylasimKaydet(form({ is: "kaydet", veri: veri({ id, surum: p.surum, videoId: v.id, zaman, hedefler: [hedef("facebook", { aciklama: "Yeni metin" })] }) })));
    expect((await P.paylasimGetir(id))!.hedefler[0]).toMatchObject({ durum: "bekliyor", aciklama: "Yeni metin" });
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it("ekrandaki sürüm eskimişse kaydetmez", async () => {
    const v = await videoKoy(dunya);
    const { paylasim: p } = await P.paylasimOlustur({ videoId: v.id, hedefler: [{ hesapId: hesap.facebook.id, aciklama: "Claude'un metni" }] }, { kim: "claude" });
    await P.paylasimGuncelle(p.id, p.surum, { hedefler: [{ hesapId: hesap.facebook.id, aciklama: "Claude değiştirdi" }] }, { kim: "claude" });
    expect(await olmadi(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ id: p.id, surum: p.surum, videoId: v.id, hedefler: [hedef("facebook", { aciklama: "Benim metnim" })] }) })))).toMatch(
      /değişti/,
    );
    expect(await olmadi(paylasim.onayla(form({ id: p.id, surum: String(p.surum) })))).toMatch(/değişti/);
    expect((await P.paylasimGetir(p.id))!).toMatchObject({ durum: "onay_bekliyor", hedefler: [{ aciklama: "Claude değiştirdi" }] });
  });

  it("onay kartı: onaylar, geri gönderir, iptal eder", async () => {
    const v = await videoKoy(dunya);
    const { paylasim: p } = await P.paylasimOlustur({ videoId: v.id, hedefler: [{ hesapId: hesap.facebook.id, aciklama: "a" }] }, { kim: "claude" });
    expect(await olmadi(paylasim.geriGonder(form({ id: p.id, surum: "1", not: " " })))).toMatch(/yaz/i);
    expect((await oldu(paylasim.geriGonder(form({ id: p.id, surum: "1", not: "Kısalt" })))).mesaj).toMatch(/Claude notunu görecek/);
    const son = (await P.paylasimGetir(p.id))!;
    expect(son).toMatchObject({ durum: "duzeltme", yoneticiNotu: "Kısalt" });
    expect((await oldu(paylasim.iptalEt(form({ id: p.id, surum: String(son.surum) })))).mesaj).toMatch(/iptal/);
  });

  it("planlı yayın not yazmadan da durdurulur, onay bekleyen ise notsuz geri gönderilmez", async () => {
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, zaman: yarin(), hedefler: [hedef("facebook")] }) })));
    const p = (await P.paylasimGetir(y.git!.split("/").at(-1)!))!;
    await oldu(paylasim.geriGonder(form({ id: p.id, surum: String(p.surum), not: " " })));
    expect((await P.paylasimGetir(p.id))!).toMatchObject({ durum: "duzeltme", yoneticiNotu: null });
  });

  it('"Paylaştım" geri alınabilir, bağlantı sonradan eklenir', async () => {
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, hedefler: [hedef("facebook")] }) })));
    const id = y.git!.split("/").at(-1)!;
    const oku = async () => (await P.paylasimGetir(id))!.hedefler[0]!;
    const db = await veritabani();
    const h = (await oku()).id;
    expect(await olmadi(paylasim.geriAl(form({ hedef: h })))).toMatch(/geri alınacak/);
    await db.update(sema.hedefler).set({ durum: "elle_bekliyor" });
    await oldu(paylasim.paylastim(form({ hedef: h })));
    expect(await oku()).toMatchObject({ durum: "yayinda", baglanti: null });
    expect(await olmadi(paylasim.paylastim(form({ hedef: h, baglanti: "javascript:alert(1)" })))).toMatch(/https/);
    await oldu(paylasim.paylastim(form({ hedef: h, baglanti: "https://www.facebook.com/reel/1" })));
    expect((await oku()).baglanti).toBe("https://www.facebook.com/reel/1");
    await oldu(paylasim.geriAl(form({ hedef: h })));
    expect(await oku()).toMatchObject({ durum: "elle_bekliyor", baglanti: null, bitti: null });
    // Panelin kendi yayınladığı gönderi elle geri alınamaz, bağlantısı değiştirilemez.
    await db.update(sema.hedefler).set({ durum: "yayinda", adim: {}, baglanti: "https://fb.com/asil" });
    await olmadi(paylasim.geriAl(form({ hedef: h })));
    await oldu(paylasim.paylastim(form({ hedef: h, baglanti: "https://fb.com/baska" })));
    expect((await oku()).baglanti).toBe("https://fb.com/asil");
  });

  it("görülen uyarı Masa'dan kalkar", async () => {
    const { masayiGetir } = await import("@/lib/masa");
    const v = await videoKoy(dunya);
    const y = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: v.id, hedefler: [hedef("facebook")] }) })));
    const h = (await P.paylasimGetir(y.git!.split("/").at(-1)!))!.hedefler[0]!;
    await (await veritabani()).update(sema.hedefler).set({ durum: "yayinda", uyari: "Yalnızca sana görünüyor.", uyariGoruldu: false, bitti: new Date() });
    const sayi = async () => (await masayiGetir()).beklenenler.filter((b) => "hedef" in b).length;
    expect(await sayi()).toBe(1);
    await oldu(paylasim.gordum(form({ hedef: h.id })));
    expect(await sayi()).toBe(0);
  });

  it("düzeltilmiş videoyla hazırlanan paylaşım, takılan hesabı kapatır", async () => {
    const [eski, yeni] = [await videoKoy(dunya), await videoKoy(dunya)];
    const ilk = await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: eski.id, hedefler: [hedef("facebook")] }) })));
    const h = (await P.paylasimGetir(ilk.git!.split("/").at(-1)!))!.hedefler[0]!;
    await (await veritabani()).update(sema.hedefler).set({ durum: "hata", hata: "Dosya kabul edilmedi" });
    await oldu(paylasim.paylasimKaydet(form({ is: "onayla", veri: veri({ videoId: yeni.id, yerine: h.id, hedefler: [hedef("facebook")] }) })));
    expect((await P.paylasimGetir(h.paylasimId))!.hedefler[0]!.durum).toBe("iptal");
  });

  it("bozuk form anlaşılır biçimde geri çevrilir", async () => {
    expect(await olmadi(paylasim.paylasimKaydet(form({ is: "onayla", veri: "{}" })))).toMatch(/Form okunamadı/);
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await olmadi(paylasim.paylasimKaydet(form({ is: "onayla", veri: "{bozuk" })))).toMatch(/Beklenmeyen/);
  });
});

describe("videolar", () => {
  const jpg = (metin: string) => new File([metin], "k.jpg", { type: "image/jpeg" });

  it("tarayıcının aldığı kareleri saklar, önceden seçilmiş kapağın üstüne yazmaz", async () => {
    const v = await videoKoy(dunya);
    await oldu(video.kareleriKaydet(form({ id: v.id, kapak: jpg("otomatik"), kareler: jpg("kareler") })));
    let [k] = await (await veritabani()).select().from(sema.videolar);
    expect(dunya.depo.get(k!.kapakYolu!)!.veri.toString()).toBe("otomatik");
    expect(k!.karelerUrl).toBeTruthy();
    await oldu(video.kapakKaydet(form({ id: v.id, kapak: jpg("benim kapağım") })));
    await oldu(video.kareleriKaydet(form({ id: v.id, kapak: jpg("otomatik 2"), kareler: jpg("kareler 2") })));
    [k] = await (await veritabani()).select().from(sema.videolar);
    expect(dunya.depo.get(k!.kapakYolu!)!.veri.toString()).toBe("benim kapağım");
  });

  it("yükleme: yer açar, dosya gelmediyse söyler, gelince kullanıma açar", async () => {
    const y = await oldu(video.yuklemeyiBaslat({ ad: "Yeni.mp4", tur: "video/mp4", boyut: 1000 }));
    const yer = y.veri as { id: string; yol: string };
    expect(await olmadi(video.yuklemeyiBitir(yer.id))).toMatch(/ulaşmadı/);
    const { sahteMp4 } = await import("./sahte/kurulum");
    dunya.dosyaKoy(yer.yol, sahteMp4());
    await oldu(video.yuklemeyiBitir(yer.id));
    expect(await olmadi(video.yuklemeyiBaslat({ ad: "x.webm", tur: "video/webm", boyut: 1 }))).toMatch(/MP4/);
    expect(await olmadi(video.kapakKaydet(form({ id: yer.id })))).toMatch(/resim seç/);
  });

  it("yükleme adresi yalnızca açılmış yer ve yalnızca yönetici için verilir", async () => {
    const { POST } = await import("@/app/api/yukleme/route");
    const iste = (yol: string, id: string) =>
      POST(
        new Request("https://panel.example.com/api/yukleme", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "blob.generate-presigned-url", payload: { pathname: yol, multipart: true, clientPayload: id } }),
        }),
      );
    const yer = (await oldu(video.yuklemeyiBaslat({ ad: "Yeni.mp4", tur: "video/mp4", boyut: 1000 }))).veri as { id: string; yol: string };
    expect((await iste("video/baska/x.mp4", yer.id)).status).toBe(400);
    expect((await iste(yer.yol, "vid_yok")).status).toBe(400);
    const hazir = await videoKoy(dunya);
    expect((await iste(hazir.dosyaYolu!, hazir.id)).status, "hazır videonun üstüne yazılamaz").toBe(400);
    istek.cerezler.clear();
    expect((await iste(yer.yol, yer.id)).status).toBe(401);
  });
});

describe("hesaplar", () => {
  it("elle ekler; yeni marka hesabın adıyla açılır, aynı adlı marka ikinci kez açılmaz", async () => {
    await oldu(hesaplar.elleEkle(form({ platform: "tiktok", ad: "@yeni.kanal", marka: "yeni", markaAdi: "" })));
    await oldu(hesaplar.elleEkle(form({ platform: "facebook", ad: "Yeni Sayfa", marka: "yeni", markaAdi: "@YENİ.kanal" })));
    const db = await veritabani();
    const markalar = await db.select().from(sema.markalar);
    expect(markalar.map((m) => m.ad)).toEqual(expect.arrayContaining(["Kıvılcım", "yeni.kanal"]));
    expect(markalar).toHaveLength(2);
    expect(await olmadi(hesaplar.elleEkle(form({ platform: "x", ad: "a" })))).toMatch(/nerede/);
    expect(await olmadi(hesaplar.elleEkle(form({ platform: "tiktok", ad: " " })))).toMatch(/kullanıcı adını/);
    expect(await olmadi(hesaplar.elleEkle(form({ platform: "tiktok", ad: "a", marka: "mrk_silinmis" })))).toMatch(/silinmiş/);
  });

  it("profil bağlantısı yapıştırılınca yalnızca kullanıcı adını alır", async () => {
    const ekle = (platform: string, ad: string) => hesaplar.elleEkle(form({ platform, ad, marka: "" }));
    const dene = async (platform: string, ad: string) => (await oldu(ekle(platform, ad))).mesaj;
    expect(await dene("tiktok", "https://www.tiktok.com/@kivilcim_yedek?lang=tr")).toBe("@kivilcim_yedek eklendi.");
    expect(await dene("instagram", "instagram.com/kutup.tv/")).toBe("@kutup.tv eklendi.");
    expect(await dene("youtube", "https://youtube.com/@AtlasTV/videos")).toBe("@AtlasTV eklendi.");
    expect(await dene("youtube", "Kıvılcım Çizgi Film")).toBe("Kıvılcım Çizgi Film eklendi.");
    expect(await dene("facebook", "https://www.facebook.com/people/Mercan-Sayfa/100012345678/")).toBe("Mercan Sayfa eklendi.");
    expect(await olmadi(ekle("tiktok", "https://www.instagram.com/kutup.tv"))).toMatch(/Instagram hesabına ait/);
    expect(await olmadi(ekle("youtube", "https://youtube.com/channel/UCabc"))).toMatch(/kullanıcı adı yok/);
    expect(await olmadi(ekle("facebook", "https://www.facebook.com/profile.php?id=1"))).toMatch(/Sayfanın adını yaz/);
    expect(await olmadi(ekle("tiktok", "Kıvılcım TV"))).toMatch(/boşluk olmaz/);
    expect(await olmadi(ekle("instagram", "https://ornek.com/x"))).toMatch(/Instagram bağlantısı değil/);
    // Yanlış ad, arkasında boş marka bırakmaz.
    await olmadi(hesaplar.elleEkle(form({ platform: "tiktok", ad: "iki kelime", marka: "yeni", markaAdi: "Boş" })));
    expect((await (await veritabani()).select().from(sema.markalar)).map((m) => m.ad)).not.toContain("Boş");
  });

  it("elle eklenen hesabın adı düzeltilir; bağlı hesabınki değişmez, dolu ad alınamaz", async () => {
    await oldu(hesaplar.elleEkle(form({ platform: "tiktok", ad: "yanlis", marka: "" })));
    await oldu(hesaplar.elleEkle(form({ platform: "tiktok", ad: "dolu", marka: "" })));
    const db = await veritabani();
    const bul = async (ad: string) => (await db.select().from(sema.hesaplar)).find((h) => h.ad === ad);
    const h = (await bul("yanlis"))!;
    expect(await olmadi(hesaplar.hesabiKaydet(form({ id: h.id, ad: "@Dolu", marka: "" })))).toMatch(/daha önce eklenmiş/);
    await oldu(hesaplar.hesabiKaydet(form({ id: h.id, ad: "@dogru", marka: "" })));
    expect(await bul("dogru")).toMatchObject({ id: h.id, kullaniciAdi: "@dogru", hariciKimlik: "elle:dogru" });
    await oldu(hesaplar.hesabiKaydet(form({ id: hesap.youtube.id, ad: "baska", marka: marka.id })));
    expect(await bul("baska")).toBeUndefined();
  });

  it("Meta listesinden yalnızca işaretlenen hesabı ekler, anahtarı ekrana göndermez", async () => {
    await (await veritabani()).delete(sema.hesaplar);
    await uygulamalariKur();
    expect(await olmadi(hesaplar.secilenleriEkle(form({})))).toMatch(/işaretle/);
    expect(await olmadi(hesaplar.secilenleriEkle(form({ sec: "facebook:yok" })))).toMatch(/listede yok/);
    const y = await oldu(hesaplar.secilenleriEkle(form({ sec: "instagram:178400", "marka:instagram:178400": marka.id })));
    expect(JSON.stringify(y)).not.toContain("EAA");
    const kayit = await (await veritabani()).select().from(sema.hesaplar);
    expect(kayit).toHaveLength(1);
    expect(kayit[0]).toMatchObject({ platform: "instagram", hariciKimlik: "178400", markaId: marka.id, durum: "bagli" });
    expect(kayit[0]!.erisim).not.toContain("EAA");
  });

  it("bağlantıyı denetler ve sonucu söyler", async () => {
    expect(await olmadi(hesaplar.simdiKontrolEt(form({ id: hesap.youtube.id })))).toMatch(/YouTube kurulumu henüz yapılmamış/);
    await uygulamalariKur();
    expect((await oldu(hesaplar.simdiKontrolEt(form({ id: hesap.youtube.id })))).mesaj).toBe("Bağlantı çalışıyor.");
    dunya.youtube.gecerliJetonlar.clear();
    dunya.youtube.yenilemeler.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await olmadi(hesaplar.simdiKontrolEt(form({ id: hesap.youtube.id })));
    vi.restoreAllMocks();
    dunya.youtube.gecerliJetonlar.add("yt-erisim");
    dunya.youtube.yenilemeler.add("yt-yenileme");
  });

  it("elle eklenen hesap otomatik bağlanınca aynı kayıt sürer", async () => {
    const db = await veritabani();
    await db.delete(sema.hesaplar);
    await uygulamalariKur();
    await oldu(hesaplar.elleEkle(form({ platform: "instagram", ad: "@Deneme", marka: marka.id })));
    const [once] = await db.select().from(sema.hesaplar);
    await oldu(hesaplar.secilenleriEkle(form({ sec: "instagram:178400" })));
    const sonra = await db.select().from(sema.hesaplar);
    expect(sonra).toHaveLength(1);
    expect(sonra[0]).toMatchObject({ id: once!.id, baglantiTuru: "api", markaId: marka.id, hariciKimlik: "178400" });
  });

  it("markayı değiştirir, hesabı kaldırır", async () => {
    await oldu(hesaplar.hesabiKaydet(form({ id: hesap.tiktok.id, marka: "" })));
    await oldu(hesaplar.hesabiKaldir(form({ id: hesap.facebook.id })));
    const h = await (await veritabani()).select().from(sema.hesaplar);
    expect(h.find((x) => x.id === hesap.tiktok.id)!.markaId).toBeNull();
    expect(h.find((x) => x.id === hesap.facebook.id)).toMatchObject({ durum: "kapali", erisim: null });
  });
});

describe("kurulum", () => {
  const google = { platform: "youtube", kimlik: "123-abc.apps.googleusercontent.com", sir: `GOCSPX-${"x".repeat(28)}` };

  it("yanlış alandan kopyalanan değeri yakalar", async () => {
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ ...google, kimlik: "GOCSPX-abc" })))).toMatch(/apps\.googleusercontent\.com/);
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ ...google, sir: "kısa" })))).toMatch(/secret/);
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ platform: "meta", kimlik: "abc", sir: "a".repeat(32) })))).toMatch(/rakam/);
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ platform: "meta", kimlik: "123456789", sir: "z".repeat(32) })))).toMatch(/32 karakter/);
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ platform: "tiktok", kimlik: "a b", sir: "a".repeat(32) })))).toMatch(/Client key/);
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ platform: "yok" })))).toMatch(/tanınmıyor/);
  });

  it("saklar, sırrı şifreler; aynı uygulamada sır boş bırakılabilir, başka uygulamada bırakılamaz", async () => {
    await oldu(kurulum.uygulamayiKaydet(form(google)));
    const [u] = await (await veritabani()).select().from(sema.uygulamalar);
    expect(JSON.stringify(u)).not.toContain("GOCSPX");
    expect(JSON.stringify(await uygulamaDurumlari())).not.toContain("GOCSPX");
    await oldu(kurulum.uygulamayiKaydet(form({ ...google, sir: "" })));
    expect(await olmadi(kurulum.uygulamayiKaydet(form({ ...google, kimlik: "999-xyz.apps.googleusercontent.com", sir: "" })))).toMatch(/gizli anahtarı da/);
  });

  it("Meta jetonunu saklar, işe yaramayanı nedeniyle geri çevirir", async () => {
    expect(await olmadi(kurulum.jetonuKaydet(form({ jeton: "" })))).toMatch(/yapıştır/);
    await uygulamalariKur();
    expect((await oldu(kurulum.jetonuKaydet(form({ jeton: " EAA\ntest " })))).mesaj).toMatch(/hesaplarını seç/);
  });
});

describe("ayarlar", () => {
  /** Marka formunda her zaman dolu gelen seçimler */
  const SECIMLER = { gizlilik: "public", kategori: "22" };

  it("panelin adresi yalnızca geçerli bir https kökü olabilir", async () => {
    const kaydet = (adres: string, dilim = "Europe/Istanbul") => ayarlar.paneliKaydet(form({ adres, dilim }));
    await oldu(kaydet("panel.ornek.com/masa?x=1"));
    expect(await ayarOku("panelAdresi")).toBe("https://panel.ornek.com");
    await oldu(kaydet("http://localhost:3000"));
    for (const a of ["http://panel.ornek.com", "ornek", "", "javascript:alert(1)", "https://"]) await olmadi(kaydet(a));
    expect(await olmadi(kaydet("https://a.com", "Mars/Kuzey"))).toMatch(/saat dilimi/);
  });

  it("onay kuralı yalnızca açık seçimle değişir", async () => {
    await olmadi(ayarlar.onayKuraliniKaydet(form({ id: marka.id })));
    await oldu(ayarlar.onayKuraliniKaydet(form({ id: marka.id, onay: "hayir" })));
    const [m] = await (await veritabani()).select().from(sema.markalar);
    expect(m!.onayGerekli).toBe(false);
  });

  it("rehberi ayıklar ve saklar", async () => {
    await oldu(
      ayarlar.markayiKaydet(
        form({
          ...SECIMLER,
          id: marka.id,
          ad: "Kıvılcım TV",
          renk: marka.renk,
          tanitim: "Çizgi film",
          hedefKitle: "",
          ton: "",
          dil: "tr",
          sabitEtiketler: "#çocuk, #masal\n  oyun ,",
          yasakliKelimeler: "bedava, ",
          kurallar: "",
        }),
      ),
    );
    const [m] = await (await veritabani()).select().from(sema.markalar);
    expect(m).toMatchObject({ ad: "Kıvılcım TV", rehber: { sabitEtiketler: ["çocuk", "masal", "oyun"], yasakliKelimeler: ["bedava"], tanitim: "Çizgi film" } });
  });

  it("varsayılanlar yeni paylaşıma uygulanır", async () => {
    await oldu(ayarlar.markayiKaydet(form({ ...SECIMLER, id: marka.id, ad: marka.ad, renk: marka.renk, gizlilik: "unlisted", kategori: "27", cocukIcin: "on", yapayZeka: "on", akistaGoster: "on" })));
    const v = await videoKoy(dunya);
    const { paylasim: p } = await P.paylasimOlustur({ videoId: v.id, hedefler: [{ hesapId: hesap.youtube.id, baslik: "a", aciklama: "" }] }, { kim: "claude" });
    expect(p.hedefler[0]!.ayarlar).toMatchObject({ gizlilik: "unlisted", kategori: "27", cocukIcin: true, yapayZeka: true });
    await olmadi(ayarlar.markayiKaydet(form({ id: marka.id, ad: marka.ad, renk: marka.renk, gizlilik: "herkes", kategori: "27" })));
    await olmadi(ayarlar.markayiKaydet(form({ id: marka.id, ad: marka.ad, renk: marka.renk, gizlilik: "public", kategori: "toString" })));
  });

  it("temizlik süresi ve şimdi temizle", async () => {
    await oldu(ayarlar.depoyuKaydet(form({ gun: "hic", sinir: "5" })));
    expect([await ayarOku("temizlikGunu"), await ayarOku("depoSiniriGb")]).toEqual([null, 5]);
    await oldu(ayarlar.depoyuKaydet(form({ gun: "14", sinir: "1" })));
    expect([await ayarOku("temizlikGunu"), await ayarOku("depoSiniriGb")]).toEqual([14, 1]);
    for (const g of ["0", "", "toString", "__proto__"]) {
      await olmadi(ayarlar.depoyuKaydet(form({ gun: g, sinir: "1" })));
      await olmadi(ayarlar.depoyuKaydet(form({ gun: "7", sinir: g })));
    }

    const db = await veritabani();
    const yayinli = await videoKoy(dunya);
    const bekleyen = await videoKoy(dunya);
    for (const [v, durum] of [
      [yayinli, "yayinda"],
      [bekleyen, "bekliyor"],
    ] as const) {
      await db.insert(sema.paylasimlar).values({ id: `pay_${v.id}`, videoId: v.id, durum: "onaylandi", olusturan: "claude", ad: "x" });
      await db.insert(sema.hedefler).values({ id: `hdf_${v.id}`, paylasimId: `pay_${v.id}`, hesapId: hesap.facebook.id, platform: "facebook", durum, bitti: durum === "yayinda" ? new Date() : null });
    }
    expect((await oldu(ayarlar.simdiTemizle(form({})))).mesaj).toMatch(/^1 videonun/);
    expect(dunya.depo.has(yayinli.dosyaYolu!)).toBe(false);
    expect(dunya.depo.has(bekleyen.dosyaYolu!)).toBe(true);
    expect((await oldu(ayarlar.simdiTemizle(form({})))).mesaj).toMatch(/Silinecek dosya yok/);
  });

  it("marka ekler, hesabı olan markayı da silebilir; hesap markasız kalır ve onay ister", async () => {
    const y = await oldu(ayarlar.markayiEkle(form({ ad: "Yeni" })));
    expect(y.git).toMatch(/^\/ayarlar\/markalar\/mrk_/);
    expect(await olmadi(ayarlar.markayiKaydet(form({ ...SECIMLER, id: marka.id, ad: "yeni", renk: marka.renk })))).toMatch(/başka bir marka/);
    await oldu(ayarlar.markayiSil(form({ id: marka.id })));
    const h = await (await veritabani()).select().from(sema.hesaplar);
    expect(h).toHaveLength(4);
    expect(h.every((x) => x.markaId === null)).toBe(true);
  });

  it("sahip bilgisi", async () => {
    await oldu(ayarlar.sahibiKaydet(form({ ad: "Örnek Kişi", eposta: "a@b.co" })));
    expect(await ayarOku("sahipEposta")).toBe("a@b.co");
    expect(await olmadi(ayarlar.sahibiKaydet(form({ ad: "", eposta: "a@b" })))).toMatch(/E-posta/);
  });
});

describe("Claude sayfası ve izin ekranı", () => {
  it("anahtar bir kez gösterilir, bağlantı kesilir", async () => {
    const y = await oldu(claude.yeniAnahtar(form({ ad: "Ev" })));
    expect((y.veri as { anahtar: string }).anahtar).toMatch(/^vfa_[\w-]{43}$/);
    const [j] = await (await veritabani()).select().from(sema.mcpJetonlar);
    await oldu(claude.baglantiyiKapat(form({ id: j!.id })));
    expect((await (await veritabani()).select().from(sema.mcpJetonlar))[0]!.iptal).not.toBeNull();
  });

  it("izin ekranındaki karar mühürlü isteğe göre işler", async () => {
    const { talebiMuhurle } = await import("@/lib/mcp/yetki");
    const talep = {
      istemci: { id: "https://claude.ai/oauth/mcp-oauth-client-metadata", ad: "Claude" },
      donus: "https://claude.ai/api/mcp/auth_callback",
      durum: "d",
      meydanOkuma: "a".repeat(43),
      kaynak: "https://panel.example.com/mcp",
      kapsam: "panel",
      koken: "https://panel.example.com",
      bitis: Date.now() + 60_000,
    };
    await expect(izin.karariBildir(form({ talep: talebiMuhurle(talep), karar: "izin" }))).rejects.toThrow(/^yönlendi: https:\/\/claude\.ai\/api\/mcp\/auth_callback\?code=/);
    await expect(izin.karariBildir(form({ talep: talebiMuhurle(talep), karar: "vazgec" }))).rejects.toThrow(/error=access_denied/);
    expect(await olmadi(izin.karariBildir(form({ talep: "uydurma", karar: "izin" })))).toMatch(/süresi doldu/);
  });
});

describe("dış kapılar", () => {
  it("günlük kontrol turu gizli anahtar varsa onu ister", async () => {
    const { GET } = await import("@/app/api/supur/route");
    const cagir = (b?: string) => GET(new Request("https://panel.example.com/api/supur", b ? { headers: { authorization: b } } : {}));
    await uygulamalariKur();
    expect(await (await cagir()).json()).toEqual({ tamam: true, calisti: true });
    expect(await (await cagir()).json(), "bir dakika içinde ikinci kez çalışmaz").toEqual({ tamam: true, calisti: false });
    vi.stubEnv("CRON_SECRET", "cok-gizli");
    expect((await cagir()).status).toBe(401);
    expect((await cagir("Bearer yanlis")).status).toBe(401);
    expect((await cagir("Bearer cok-gizli")).status).toBe(200);
    vi.stubEnv("GIZLI_ANAHTAR", "");
    expect((await cagir("Bearer cok-gizli")).status).toBe(503);
  });

  it("TikTok'un adres doğrulama dosyası", async () => {
    const { GET } = await import("@/app/api/tiktok-dogrulama/route");
    const oku = (kod: string) => GET(new NextRequest(`https://panel.example.com/api/tiktok-dogrulama?kod=${encodeURIComponent(kod)}`));
    expect(await oku("AbC123xyz789").text()).toBe("tiktok-developers-site-verification=AbC123xyz789");
    expect(await GET(new NextRequest("https://panel.example.com/tiktokAbC123xyz789.txt")).text()).toBe("tiktok-developers-site-verification=AbC123xyz789");
    for (const k of ["", "kısa", "<script>alert(1)</script>", "a".repeat(81)]) expect(oku(k).status).toBe(404);
  });

  it("temizlik: kullanılmayan uygulama kayıtları, eski kodlar ve bozuk yüklemeler silinir", async () => {
    const db = await veritabani();
    const once = (gun: number) => new Date(Date.now() - gun * 86_400_000);
    await db.insert(sema.mcpIstemciler).values([
      { id: "ist_eski", ad: "a", yonlendirmeler: [], tur: "kayit", olusturuldu: once(8) },
      { id: "ist_yeni", ad: "a", yonlendirmeler: [], tur: "kayit" },
      { id: "ist_bagli", ad: "a", yonlendirmeler: [], tur: "kayit", olusturuldu: once(30) },
      { id: "https://claude.ai/x", ad: "a", yonlendirmeler: [], tur: "belge", olusturuldu: once(30) },
    ]);
    await db
      .insert(sema.mcpJetonlar)
      .values({ id: "jtn_1", tur: "oauth", istemciId: "ist_bagli", istemciAdi: "a", erisimOzet: "o", kapsam: "panel", kaynak: "x", yenilemeBitis: new Date(Date.now() + 1e9) });
    const { supur } = await import("@/lib/yayin/supur");
    await db.delete(sema.sayaclar);
    await ayarYaz("temizlikGunu", null);
    expect(await supur({ gunluk: true })).toBe(true);
    expect((await db.select().from(sema.mcpIstemciler)).map((i) => i.id).sort()).toEqual(["https://claude.ai/x", "ist_bagli", "ist_yeni"]);
    expect((await db.select().from(sema.mcpJetonlar).where(eq(sema.mcpJetonlar.id, "jtn_1"))).length).toBe(1);
    await hesapKoy("facebook", { hariciKimlik: "1" });
  });
});
