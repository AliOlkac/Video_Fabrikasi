import { afterEach, describe, expect, it, vi } from "vitest";
import { adresiDenetle, acikAdresMi } from "@/lib/guvenlik/guvenli-indir";
import { oturumGecerliMi, oturumUret, sifreDogruMu } from "@/lib/guvenlik/oturum";
import { coz, sifrele } from "@/lib/guvenlik/sifreleme";
import { etiketleriAyir, kisalt, metinSorunlari, metniDuzenle, tamMetin } from "@/lib/metin";
import { mp4Bilgisi } from "@/lib/mp4";
import { ortamDurumu, ortamHazir } from "@/lib/ortam";
import { metindenZamana, okunakliZaman, yerelGirdi } from "@/lib/zaman";
import { sahteMp4 } from "./sahte/kurulum";

afterEach(() => vi.unstubAllEnvs());

describe("şifreleme", () => {
  it("yalnızca aynı yerde ve aynı anahtarla açılır", () => {
    const s = sifrele("gizli jeton", "hesap:youtube:1:erisim");
    expect(s).not.toContain("gizli");
    expect(sifrele("gizli jeton", "hesap:youtube:1:erisim")).not.toBe(s);
    expect(coz(s, "hesap:youtube:1:erisim")).toBe("gizli jeton");
    expect(() => coz(s, "hesap:youtube:2:erisim")).toThrow(/GIZLI_ANAHTAR değişmiş/);
    const [a, b, c, d] = s.split(".") as [string, string, string, string];
    expect(() => coz([a, b, `${c.slice(0, -2)}AA`, d].join("."), "hesap:youtube:1:erisim")).toThrow();
    expect(() => coz([a, b, c, d.slice(0, 6)].join("."), "hesap:youtube:1:erisim")).toThrow();
    vi.stubEnv("GIZLI_ANAHTAR", "bambaska-bir-anahtar-bambaska-bir-anahtar");
    expect(() => coz(s, "hesap:youtube:1:erisim")).toThrow();
  });
});

describe("oturum", () => {
  it("imzasız, süresi geçmiş ya da şifre değişmiş oturumu kabul etmez", () => {
    const { deger } = oturumUret();
    expect(oturumGecerliMi(deger)).toBe(true);
    expect(oturumGecerliMi(undefined)).toBe(false);
    expect(oturumGecerliMi("a.b.c")).toBe(false);
    expect(oturumGecerliMi(deger.replace(/^\d/, "9"))).toBe(false);
    expect(oturumGecerliMi(deger, Date.now() + 91 * 86_400_000)).toBe(false);
    vi.stubEnv("PANEL_SIFRESI", "yeni-sifre-12345");
    expect(oturumGecerliMi(deger)).toBe(false);
    expect(sifreDogruMu("yeni-sifre-12345")).toBe(true);
    expect(sifreDogruMu("yeni-sifre-1234")).toBe(false);
    vi.stubEnv("PANEL_SIFRESI", "");
    expect(sifreDogruMu("")).toBe(false);
  });
});

describe("dış adres denetimi", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "192.168.1.1",
    "172.20.0.1",
    "100.64.1.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "224.0.0.1",
    "x",
  ])("%s kapalıdır", (ip) => expect(acikAdresMi(ip)).toBe(false));
  it.each(["8.8.8.8", "142.250.1.1", "2a00:1450:4001:81b::200e"])("%s açıktır", (ip) => expect(acikAdresMi(ip)).toBe(true));
  it("yalnızca düz https adreslerini kabul eder", () => {
    for (const a of ["http://a.com/x", "https://k:s@a.com/x", "https://a.com:8443/x", "file:///etc/passwd", "a.com"]) expect(() => adresiDenetle(a), a).toThrow();
    expect(adresiDenetle("https://a.com/x").hostname).toBe("a.com");
  });
});

describe("metin kuralları", () => {
  const m = (ek = {}) => ({ baslik: "Başlık", aciklama: "Açıklama", etiketler: [] as string[], ...ek });
  const hatalar = (p: Parameters<typeof metinSorunlari>[0], x: ReturnType<typeof m>) =>
    metinSorunlari(p, metniDuzenle(p, x))
      .filter((s) => s.tur === "hata")
      .map((s) => s.mesaj)
      .join("\n");

  it("görünmeyen karakterleri ve uzun boşlukları atar, emojilere dokunmaz", () => {
    const aile = "👨\u200d👩\u200d👧";
    expect(metniDuzenle("tiktok", m({ aciklama: `A\u202eB\u200b${aile}  \n\n\n\n\n\n\nSon\u2066` })).aciklama).toBe(`AB${aile}\n\n\nSon`);
    expect(kisalt("Kısa", 10)).toBe("Kısa");
    expect(kisalt(`abc${aile}def`, 8)).toBe("abc…");
    expect(kisalt("Uzun bir başlık yazısı", 10)).toBe("Uzun bir…");
  });

  it("etiketleri platforma göre yazar ve yinelemez", () => {
    expect(tamMetin("tiktok", metniDuzenle("tiktok", m({ aciklama: "Selam #Bilim", etiketler: ["#bilim", "Uzay, gezegen", "İnsan", "çizgi film", "#a #b"] })))).toBe(
      "Selam #Bilim\n\n#Uzay #gezegen #İnsan #çizgifilm #a #b",
    );
    expect(etiketleriAyir("tiktok", "#çizgi film, futbol  #gol")).toEqual(["çizgi", "film", "futbol", "gol"]);
    expect(etiketleriAyir("youtube", "çizgi film, futbol , #gol")).toEqual(["çizgi film", "futbol", "gol"]);
    expect(metniDuzenle("youtube", m({ etiketler: ["#uzay", "kara delik, kara delik"], baslik: "A <b>\n c" }))).toMatchObject({ etiketler: ["uzay", "kara delik"], baslik: "A b c" });
  });

  it("sınırları platformun saydığı gibi sayar", () => {
    expect(hatalar("youtube", m({ baslik: "" }))).toMatch(/başlık gerekli/);
    expect(hatalar("youtube", m({ baslik: "a".repeat(101) }))).toMatch(/100 karakter/);
    expect(hatalar("youtube", m({ aciklama: "ş".repeat(2501) }))).toMatch(/5002 bayt/);
    expect(hatalar("youtube", m({ aciklama: "a".repeat(5000) }))).toBe("");
    expect(hatalar("youtube", m({ etiketler: Array.from({ length: 60 }, (_, i) => `etiket no ${i}`) }))).toMatch(/500 karakteri/);
    expect(hatalar("instagram", m({ aciklama: "a".repeat(2195), etiketler: ["uzun"] }))).toMatch(/2200/);
    expect(hatalar("instagram", m({ etiketler: ["a", "b", "c", "d", "e"] }))).toBe("");
    expect(hatalar("instagram", m({ aciklama: "#a #b", etiketler: ["c", "d", "e", "f"] }))).toMatch(/En fazla 5/);
    expect(hatalar("tiktok", m({ aciklama: "" }))).toBe("");
  });
});

describe("saat", () => {
  it("İstanbul saatini doğru çevirir", () => {
    expect(metindenZamana("2027-01-24T19:30", "Europe/Istanbul")!.toISOString()).toBe("2027-01-24T16:30:00.000Z");
    expect(metindenZamana("2027-01-24 19:30", "Europe/Istanbul")!.toISOString()).toBe("2027-01-24T16:30:00.000Z");
    expect(metindenZamana("2027-01-24T19:30:00+01:00", "Europe/Istanbul")!.toISOString()).toBe("2027-01-24T18:30:00.000Z");
    expect(metindenZamana("2027-03-28T03:30", "Europe/Berlin")!.toISOString()).toBe("2027-03-28T01:30:00.000Z");
    for (const x of ["yarın", "2027-02-31T10:00", "2027-13-01T10:00", "2027-01-24", "24.01.2027 19:30"]) expect(metindenZamana(x, "Europe/Istanbul"), x).toBeNull();
    expect(yerelGirdi(new Date("2027-01-24T22:30:00Z"), "Europe/Istanbul")).toBe("2027-01-25T01:30");
    const simdi = new Date("2027-01-24T10:00:00Z");
    expect(okunakliZaman(new Date("2027-01-24T16:30:00Z"), "Europe/Istanbul", simdi)).toBe("Bugün 19:30");
    expect(okunakliZaman(new Date("2027-01-24T21:30:00Z"), "Europe/Istanbul", simdi)).toBe("Yarın 00:30");
    expect(okunakliZaman(new Date("2027-01-30T16:30:00Z"), "Europe/Istanbul", simdi)).toBe("30 Ocak Cumartesi 19:30");
  });
});

describe("mp4 okuma", () => {
  const oku = (b: Buffer) => mp4Bilgisi(b.byteLength, async (bas, son) => new Uint8Array(b.subarray(bas, son + 1)));
  it("süreyi ve boyutu bulur", async () => {
    expect(await oku(sahteMp4({ sureSn: 12.3, genislik: 720, yukseklik: 1280 }))).toEqual({ sureSn: 12.3, genislik: 720, yukseklik: 1280 });
  });
  it("bozuk dosyada takılıp kalmaz", async () => {
    await expect(oku(Buffer.from("merhaba dünya, ben video değilim"))).rejects.toThrow();
    await expect(oku(Buffer.alloc(100))).rejects.toThrow();
    await expect(oku(Buffer.alloc(0))).rejects.toThrow();
    const sifirBoy = sahteMp4({ boyut: 5000 });
    sifirBoy.writeUInt32BE(4, 20);
    await oku(sifirBoy).catch(() => {});
  });
});

describe("ortam", () => {
  it("eksik ve zayıf ayarları söyler; video deposu eksikken de panel açılır", () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    expect(ortamDurumu()).toEqual({ veritabani: null, depo: null, sifre: null, anahtar: null });
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    expect(ortamDurumu().depo).toMatch(/Blob/);
    expect(ortamHazir()).toBe(true);
    vi.stubEnv("PANEL_SIFRESI", "kisa");
    vi.stubEnv("GIZLI_ANAHTAR", "");
    expect(ortamDurumu()).toMatchObject({ sifre: expect.stringMatching(/çok kısa/), anahtar: expect.stringMatching(/sonra değiştirme/) });
    expect(ortamHazir()).toBe(false);
  });

  it("veritabanı yoksa panel açılmaz", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("POSTGRES_URL", "");
    expect(ortamDurumu().veritabani).toMatch(/Neon/);
    expect(ortamHazir()).toBe(false);
    vi.stubEnv("POSTGRES_URL", "postgres://x");
    expect(ortamHazir()).toBe(true);
  });
});
