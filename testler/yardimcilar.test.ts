import { afterEach, describe, expect, it, vi } from "vitest";
import { anaAlanAdi } from "@/lib/alan-adi";
import { eksikKareler } from "@/lib/eksik-kareler";
import { eklemeYolu } from "@/lib/ekleme-yolu";
import { gosterilecekHata, IsKurali, SurumDegisti } from "@/lib/hata";
import { markaTahmini } from "@/lib/marka-tahmini";
import type { UygulamaPlatformu } from "@/lib/platformlar/tipler";
import type { UygulamaDurumu } from "@/lib/uygulamalar";
import { cumledeZaman, gecenSure, gunBasi, okunakliZamanda, saatte, sureMetni } from "@/lib/zaman";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { guvenliYol, istemciAgi, kaliciAdres } = await import("@/lib/adres");

afterEach(() => vi.restoreAllMocks());

const IST = "Europe/Istanbul";
const ist = (saat: string, gun = "2026-01-24") => new Date(`${gun}T${saat}:00+03:00`);

describe("saatin cümle içinde yazılışı", () => {
  it("eki okunuşa uydurur", () => {
    const beklenen: Record<string, string> = {
      "19:30": "19:30'da",
      "18:00": "18:00'de",
      "20:15": "20:15'te",
      "09:00": "09:00'da",
      "10:00": "10:00'da",
      "20:00": "20:00'de",
      "00:00": "00:00'da",
      "13:00": "13:00'te",
      "14:40": "14:40'ta",
      "12:50": "12:50'de",
      "23:59": "23:59'da",
      "16:06": "16:06'da",
      "08:01": "08:01'de",
    };
    for (const [saat, metin] of Object.entries(beklenen)) expect(saatte(ist(saat), IST)).toBe(metin);
  });

  it("gün adı küçük harfle başlar, tarih olduğu gibi kalır", () => {
    const simdi = ist("12:00");
    expect(okunakliZamanda(ist("19:30"), IST, simdi)).toBe("bugün 19:30'da");
    expect(okunakliZamanda(ist("09:00", "2026-01-25"), IST, simdi)).toBe("yarın 09:00'da");
    expect(okunakliZamanda(ist("09:00", "2026-02-07"), IST, simdi)).toBe("7 Şubat Cumartesi 09:00'da");
    expect(cumledeZaman(ist("09:00", "2026-01-25"), IST, simdi)).toBe("yarın 09:00");
    expect(cumledeZaman(ist("09:00", "2026-02-07"), IST, simdi)).toBe("7 Şubat Cumartesi 09:00");
  });

  it("gün başı ve süreler", () => {
    expect(gunBasi(ist("02:00"), IST).toISOString()).toBe("2026-01-23T21:00:00.000Z");
    expect(gunBasi(new Date("2026-01-23T22:30:00Z"), IST).toISOString()).toBe("2026-01-23T21:00:00.000Z");
    expect([26, 75, 60, 3600, 5400, 0.4, 0, null].map(sureMetni)).toEqual(["26 saniye", "1 dakika 15 saniye", "1 dakika", "1 saat", "1 saat 30 dakika", "1 saniye", "", ""]);
    const simdi = new Date();
    expect([5, 120, 7200, 172_800, 90 * 86_400].map((sn) => gecenSure(new Date(simdi.getTime() - sn * 1000), simdi))).toEqual(["az önce", "2 dakika önce", "2 saat önce", "2 gün önce", "3 ay önce"]);
  });
});

describe("adresler", () => {
  it("girişten sonra yalnızca panelin içine dönülür", () => {
    expect(guvenliYol("/videolar?ara=x")).toBe("/videolar?ara=x");
    for (const y of [
      "//kotu.example",
      "/\\kotu.example",
      "https://kotu.example",
      "/a\nb",
      "",
      null,
      undefined,
      5,
      "/\t/kotu.example",
      "/.//kotu.example/giris",
      "/x/..//kotu.example",
      "/./\\kotu.example",
      "/%2e//kotu.example",
    ]) {
      expect(guvenliYol(y), String(y)).toBe("/");
    }
  });

  it("deneme sayacı IPv6'da aynı ağı tek kişi sayar", () => {
    const ag = (ip?: string) => istemciAgi(new Headers(ip ? { "x-forwarded-for": ip } : {}));
    expect(["1.2.3.4", "1.2.3.4, 10.0.0.1", "::ffff:1.2.3.4"].map(ag)).toEqual(Array(3).fill("1.2.3.4"));
    expect(["2001:db8:1:2::1", "2001:0DB8:1:2:ffff:1:2:3", "2001:db8:1:2:a::"].map(ag)).toEqual(Array(3).fill("2001:db8:1:2"));
    expect([ag("2001:db8::1"), ag("2001:db8:1:3::1"), ag("::1"), ag()]).toEqual(["2001:db8:0:0", "2001:db8:1:3", "0:0:0:0", "bilinmiyor"]);
  });

  it("kalıcı adres", () => {
    expect(kaliciAdres("https://panel-x1.vercel.app", "panel.vercel.app")).toBe("https://panel.vercel.app");
    expect(kaliciAdres("https://panel.ornek.com", "panel.vercel.app")).toBe("https://panel.ornek.com");
    expect(kaliciAdres("http://localhost:3000", undefined)).toBe("http://localhost:3000");
  });

  it("Google'a yazılacak alan adı", () => {
    expect(["https://panel.vercel.app", "https://ornek.com", "https://panel.ornek.com", "https://a.b.ornek.com.tr", "https://ornek.com.tr"].map(anaAlanAdi)).toEqual([
      "panel.vercel.app",
      "ornek.com",
      "ornek.com",
      "ornek.com.tr",
      "ornek.com.tr",
    ]);
  });
});

describe("hata mesajı", () => {
  it("bilinen neden aynen, bilinmeyen hata yalnızca kodla gösterilir", () => {
    expect(gosterilecekHata(new IsKurali("Olmaz.", ["çünkü"]))).toEqual({ mesaj: "Olmaz.", ayrintilar: ["çünkü"] });
    expect(gosterilecekHata(new SurumDegisti()).mesaj).toMatch(/değişti/);
    const kayit = vi.spyOn(console, "error").mockImplementation(() => {});
    const g = gosterilecekHata(new Error("Failed query: select sifre from x"));
    expect(JSON.stringify(g)).not.toMatch(/select|sifre/);
    const kod = /[A-Z0-9]{4,6}$/.exec(g.ayrintilar[0]!)![0];
    expect(String(kayit.mock.calls[0]![0])).toContain(kod);
  });
});

describe("hesap ekleme kolaylıkları", () => {
  const MARKALAR = [
    { id: "1", ad: "Kıvılcım" },
    { id: "2", ad: "Atlas" },
    { id: "3", ad: "Atlas Çocuk" },
    { id: "4", ad: "TV" },
  ];
  const tahmin = (ad: string, kullaniciAdi: string | null = null) => markaTahmini({ ad, kullaniciAdi }, MARKALAR);

  it("hesabın adından markasını tahmin eder, emin değilse boş bırakır", () => {
    expect(tahmin("x", "@kivilcim.tv")).toBe("1");
    expect(tahmin("KIVILCIM Resmi")).toBe("1");
    expect(tahmin("Atlas Çocuk Kanalı")).toBe("3");
    expect(tahmin("atlas_official")).toBe("2");
    expect(tahmin("Bambaşka", "@bambaska")).toBeNull();
    expect(tahmin("Benim TV")).toBeNull();
    expect(tahmin("", null)).toBeNull();
  });

  it("her platform için en kısa ekleme yolunu gösterir", () => {
    const u = (kurulu: UygulamaPlatformu[], jetonVar = false) =>
      Object.fromEntries(
        (["youtube", "tiktok", "meta"] as const).map((p) => [p, { platform: p, kurulu: kurulu.includes(p), istemciKimligi: "", secenekler: {}, jetonVar, jetonBitis: null }]),
      ) as Record<UygulamaPlatformu, UygulamaDurumu>;
    expect(eklemeYolu("youtube", u([]))).toMatchObject({ href: "/kurulum/youtube", disari: false });
    expect(eklemeYolu("youtube", u(["youtube"]), "mrk_1")).toMatchObject({ href: "/baglan/youtube?marka=mrk_1", disari: true });
    expect(eklemeYolu("tiktok", u([]), "mrk_1")).toMatchObject({ href: "/hesaplar/elle?platform=tiktok&marka=mrk_1", disari: false });
    expect(eklemeYolu("instagram", u(["meta"]))).toMatchObject({ href: "/kurulum/meta" });
    expect(eklemeYolu("facebook", u(["meta"], true))).toMatchObject({ href: "/hesaplar/sec?platform=facebook", disari: false });
  });
});

describe("eksik kareler", () => {
  it("yalnızca hazır ve eksik videolar, en çok üç tane, yinelenmeden", () => {
    const v = (id: string, ek = {}) => ({ id, durum: "hazir" as const, dosyaUrl: `https://d/${id}`, kapakUrl: "k", karelerUrl: null, ...ek });
    expect(
      eksikKareler([v("a"), v("a"), v("b", { karelerUrl: "x" }), v("c", { durum: "yukleniyor" }), v("d", { dosyaUrl: null }), v("e", { kapakUrl: null, karelerUrl: "x" }), v("f"), v("g")]).map(
        (x) => x.id,
      ),
    ).toEqual(["a", "e", "f"]);
  });
});
