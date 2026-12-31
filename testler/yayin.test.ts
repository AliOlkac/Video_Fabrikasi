import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hedef, Hesap } from "@/lib/db/sema";
import type { HedefGirdisi } from "@/lib/paylasimlar";
import type { Platform } from "@/lib/platformlar/tipler";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, markaVeHesaplar, uygulamalariKur, videoKoy, yeniVeritabani } from "./sahte/kurulum";

// Beklemeler testte anında geçer; zamanlayıcının kurulması ayrıca denenir.
vi.mock("@/lib/platformlar/ortak", async (asil) => ({ ...(await asil<object>()), bekle: async () => {} }));
const baslatilan: { id: string; surum: number }[] = [];
vi.mock("@/lib/yayin/baslat", () => ({
  KURMA_UFKU_MS: 48 * 3_600_000,
  yayiniBaslat: async (p: { id: string; surum: number }) => {
    baslatilan.push({ id: p.id, surum: p.surum });
    return true;
  },
}));

const { paylasimOlustur, paylasimOnayla, paylasimGetir, paylasimGuncelle, paylasimIptal, hedefiYenidenDene, hedefiTamamla } = await import("@/lib/paylasimlar");
const { hedefiYurut, hedefiKontrolEt } = await import("@/lib/yayin/motor");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let hesap: Record<Platform, Hesap>;
const CLAUDE = { kim: "claude" as const, istemci: "Claude" };
const BEN = { kim: "yonetici" as const };

beforeAll(async () => {
  kapat = await yeniVeritabani();
  await uygulamalariKur();
});
afterAll(() => kapat());
beforeEach(async () => {
  dunya = await dunyaKur();
  const db = await veritabani();
  await db.delete(sema.paylasimlar);
  await db.delete(sema.hesaplar);
  await db.delete(sema.markalar);
  hesap = (await markaVeHesaplar()).hesap;
  baslatilan.length = 0;
});
afterEach(async () => {
  expect(dunya.ihlaller).toEqual([]);
  await dunya.durdur();
});

const METIN: Record<Platform, Omit<HedefGirdisi, "hesapId">> = {
  youtube: { baslik: "Deneme başlığı", aciklama: "Açıklama metni", etiketler: ["deneme", "uzun etiket"] },
  tiktok: { aciklama: "TikTok metni", etiketler: ["deneme"] },
  instagram: { aciklama: "Instagram metni", etiketler: ["deneme", "reels"] },
  facebook: { aciklama: "Facebook metni", etiketler: ["deneme"] },
};

async function onayli(platformlar: Platform[], s: { video?: Parameters<typeof videoKoy>[1]; ek?: Partial<HedefGirdisi> } = {}) {
  const video = await videoKoy(dunya, s.video);
  const { paylasim } = await paylasimOlustur({ videoId: video.id, hedefler: platformlar.map((p) => ({ hesapId: hesap[p].id, ...METIN[p], ...s.ek })) }, CLAUDE);
  expect(paylasim.durum).toBe("onay_bekliyor");
  const onaylanan = await paylasimOnayla(paylasim.id, paylasim.surum);
  return { video, paylasim: onaylanan, hedef: onaylanan.hedefler[0]! };
}

async function hedefOku(id: string): Promise<Hedef> {
  const db = await veritabani();
  return (await db.select().from(sema.hedefler).where(eq(sema.hedefler.id, id)))[0]!;
}

/** Zamanlayıcının yaptığını yapar: bitene kadar yeniden çağırır, bekleme süresini atlar. */
async function sonuna(hedefId: string, surum: number, enCok = 40): Promise<Hedef> {
  const db = await veritabani();
  for (let i = 0; i < enCok; i++) {
    const s = await hedefiYurut(hedefId, surum, 210_000);
    if (s.tur !== "bekle") return hedefOku(hedefId);
    await db
      .update(sema.hedefler)
      .set({ sonraki: null, kilitBitis: new Date(0) })
      .where(eq(sema.hedefler.id, hedefId));
  }
  throw new Error("Yayın bitmedi");
}

describe("YouTube", () => {
  it("videoyu parça parça yükler, metni ve görünürlüğü doğru gönderir", async () => {
    const { video, paylasim, hedef } = await onayli(["youtube"], { video: { boyut: 20 * 1024 * 1024 + 123 }, ek: { ayarlar: { yapayZeka: true } } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", hata: null, uyari: null, kilit: null });
    const [y] = dunya.youtube.videolar;
    expect(dunya.youtube.videolar).toHaveLength(1);
    expect(y!.veri.equals(video.veri)).toBe(true);
    expect(h.baglanti).toBe(`https://youtu.be/${y!.id}`);
    expect(y!.kaynak).toMatchObject({
      snippet: { title: "Deneme başlığı", description: "Açıklama metni", tags: ["deneme", "uzun etiket"], defaultLanguage: "tr" },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
    });
  });

  it("yükleme ortasında bağlantı koparsa kaldığı yerden sürer, ikinci video açmaz", async () => {
    const { video, paylasim, hedef } = await onayli(["youtube"], { video: { boyut: 18 * 1024 * 1024 } });
    dunya.ariza((i) => i.yontem === "PUT" && /^bytes 8388608-/.test(String(i.basliklar["content-range"])), "kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.youtube.oturumlar.size).toBe(1);
    expect(dunya.youtube.videolar).toHaveLength(1);
    expect(dunya.youtube.videolar[0]!.veri.equals(video.veri)).toBe(true);
  });

  it("son parçanın yanıtı kaybolursa videoyu yeniden yüklemez", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "PUT" && /^bytes 0-/.test(String(i.basliklar["content-range"])), "isle-kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.youtube.videolar).toHaveLength(1);
  });

  it("oturum kaybolduysa kanala bakar; video oradaysa onu sahiplenir", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "PUT" && /^bytes 0-/.test(String(i.basliklar["content-range"])), "isle-kopar");
    await hedefiYurut(hedef.id, paylasim.surum, 210_000);
    dunya.youtube.oturumlar.clear();
    const db = await veritabani();
    await db.update(sema.hedefler).set({ sonraki: null }).where(eq(sema.hedefler.id, hedef.id));
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(h.hariciKimlik).toBe(dunya.youtube.videolar[0]!.id);
    expect(dunya.youtube.videolar).toHaveLength(1);
  });

  it("her şey gitti ama sonuç bilinmiyorsa kendiliğinden yeniden yüklemez, yöneticiye sorar", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "PUT" && /^bytes 0-/.test(String(i.basliklar["content-range"])), "isle-kopar");
    await hedefiYurut(hedef.id, paylasim.surum, 210_000);
    dunya.youtube.oturumlar.clear();
    dunya.youtube.videolar = [];
    const db = await veritabani();
    await db.update(sema.hedefler).set({ sonraki: null }).where(eq(sema.hedefler.id, hedef.id));
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("belirsiz");
    await expect(hedefiYenidenDene(hedef.id, CLAUDE)).rejects.toThrow(/yönetici/);
    const yeni = await hedefiYenidenDene(hedef.id, BEN);
    expect((await sonuna(hedef.id, yeni.surum)).durum).toBe("yayinda");
    expect(dunya.youtube.videolar).toHaveLength(1);
  });

  it("jeton geçersizse yenileyip sürer", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.youtube.gecerliJetonlar.clear();
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
  });

  it("izin geri alındıysa hesabı 'yeniden bağla' yapar ve boşuna denemez", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.youtube.gecerliJetonlar.clear();
    dunya.youtube.yenilemeler.clear();
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("hata");
    expect(h.hata).toMatch(/yeniden bağla/);
    const p = (await paylasimGetir(paylasim.id))!;
    expect(p.hedefler[0]!.hesap.durum).toBe("yeniden_bagla");
    expect(p.genel).toBe("sorunlu");
  });

  it("YouTube videoyu gizli yaptıysa bunu söyler", async () => {
    dunya.youtube.zorlaGizlilik = "private";
    const { paylasim, hedef } = await onayli(["youtube"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(h.uyari).toMatch(/Gizli/);
  });

  it("kota dolduysa ısrar etmez", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "POST" && i.yol.includes("/upload/"), "yanit", { durum: 403, yanit: { error: { errors: [{ reason: "quotaExceeded" }] } }, kac: 9 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "hata", deneme: 1, hataKodu: "quotaExceeded" });
  });

  it("geçici hatada dört kez dener, sonra durur", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "POST" && i.yol.includes("/upload/"), "yanit", { durum: 503, yanit: { error: { message: "backend" } }, kac: 9 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "hata", deneme: 4 });
    expect(h.hata).toMatch(/4 kez denendi/);
  });
});

describe("TikTok", () => {
  it("videoyu gelen kutusuna taslak olarak bırakır", async () => {
    const { video, paylasim, hedef } = await onayli(["tiktok"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    expect(dunya.tiktok.gonderiler).toHaveLength(1);
    expect(dunya.tiktok.gonderiler[0]!.veri.equals(video.veri)).toBe(true);
    expect((await paylasimGetir(paylasim.id))!.genel).toBe("senden_bekleniyor");
  });

  it("büyük dosyayı TikTok'un parça kuralına göre böler", async () => {
    const { video, paylasim, hedef } = await onayli(["tiktok"], { video: { boyut: 73_500_111 } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    const g = dunya.tiktok.gonderiler[0]!;
    expect(g.adet).toBe(7);
    expect(g.veri.equals(video.veri)).toBe(true);
  });

  it("parça yarıda koparsa baştan başlar, yarım taslak kimseye görünmez", async () => {
    const { paylasim, hedef } = await onayli(["tiktok"], { video: { boyut: 70_000_000 } });
    dunya.ariza((i) => i.sunucu === "open-upload.tiktokapis.com" && /^bytes 10000000-/.test(String(i.basliklar["content-range"])), "yanit", { durum: 500 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    expect(dunya.tiktok.gonderiler.filter((g) => g.durum === "SEND_TO_USER_INBOX")).toHaveLength(1);
  });

  it("telefondan paylaşılınca bunu kendiliğinden öğrenir ve numarayı bozmaz", async () => {
    const { paylasim, hedef } = await onayli(["tiktok"]);
    await sonuna(hedef.id, paylasim.surum);
    const db = await veritabani();
    await db
      .update(sema.hesaplar)
      .set({ kapsamlar: ["video.upload", "video.list"] })
      .where(eq(sema.hesaplar.id, hesap.tiktok.id));
    await hedefiKontrolEt(hedef.id);
    expect((await hedefOku(hedef.id)).durum).toBe("gelen_kutusunda");
    dunya.tiktok.gonderiler[0]!.durum = "PUBLISH_COMPLETE";
    await hedefiKontrolEt(hedef.id);
    const h = await hedefOku(hedef.id);
    expect(h).toMatchObject({ durum: "yayinda", hariciKimlik: "7412345678901234567", istatistik: { izlenme: 500, begeni: 40 } });
    expect(h.baglanti).toContain("7412345678901234567");
  });

  it("beş taslak birikmişse ne yapılacağını söyler", async () => {
    dunya.ariza((i) => i.yol.includes("/inbox/video/init/"), "yanit", { durum: 403, yanit: { error: { code: "spam_risk_too_many_pending_share" } } });
    const { paylasim, hedef } = await onayli(["tiktok"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("hata");
    expect(h.hata).toMatch(/5 taslak/);
  });

  it("doğrudan yayında metni ve ayarları gönderir", async () => {
    const db = await veritabani();
    await db
      .update(sema.hesaplar)
      .set({ kapsamlar: ["video.upload", "video.publish"] })
      .where(eq(sema.hesaplar.id, hesap.tiktok.id));
    const { paylasim, hedef } = await onayli(["tiktok"], { ek: { ayarlar: { mod: "dogrudan", gizlilik: "SELF_ONLY", yapayZeka: true, yorum: false } } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", hariciKimlik: "7412345678901234567" });
    expect(dunya.tiktok.gonderiler[0]!.bilgi).toMatchObject({
      title: "TikTok metni\n\n#deneme",
      privacy_level: "SELF_ONLY",
      disable_comment: true,
      disable_stitch: true,
      is_aigc: true,
      brand_content_toggle: false,
    });
  });
});

describe("Instagram", () => {
  it("Reels olarak yayınlar", async () => {
    const { video, paylasim, hedef } = await onayli(["instagram"], { video: { kapak: true }, ek: { ayarlar: { yapayZeka: true } } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.meta.gonderiler).toHaveLength(1);
    const g = dunya.meta.gonderiler[0]!;
    expect(g.metin).toBe("Instagram metni\n\n#deneme #reels");
    expect(g.kapsayici.alanlar).toMatchObject({ share_to_feed: "true", is_ai_generated: "true", cover_url: video.kapakUrl });
    expect(h.baglanti).toBe(`https://www.instagram.com/reel/${g.id}/`);
  });

  it("adresten çekemezse dosyayı kendisi gönderir", async () => {
    dunya.meta.adrestenCeker = false;
    const { video, paylasim, hedef } = await onayli(["instagram"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.meta.gonderiler).toHaveLength(1);
    expect(dunya.meta.gonderiler[0]!.kapsayici.veri.equals(video.veri)).toBe(true);
  });

  it("yayınla isteğinin yanıtı kaybolursa hesaba bakar, ikinci kez yayınlamaz", async () => {
    const { paylasim, hedef } = await onayli(["instagram"]);
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "isle-kopar");
    expect(await hedefiYurut(hedef.id, paylasim.surum, 210_000)).toEqual({ tur: "bitti" });
    const h = await hedefOku(hedef.id);
    expect(h.durum).toBe("yayinda");
    expect(h.hariciKimlik).toBe(dunya.meta.gonderiler[0]!.id);
    expect(dunya.meta.gonderiler).toHaveLength(1);
    expect(dunya.meta.kapsayicilar.size).toBe(1);
  });

  it("Instagram kendi durumunu geç güncellese bile aynı videoyu iki kez yayınlamaz", async () => {
    dunya.meta.durumGecikir = true;
    const { paylasim, hedef } = await onayli(["instagram"]);
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "isle-kopar");
    // Hesaba ilk bakıldığında gönderi listede henüz görünmüyor.
    dunya.ariza((i) => i.yontem === "GET" && i.yol.endsWith("/media"), "yanit", { durum: 200, yanit: { data: [] } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", hariciKimlik: dunya.meta.gonderiler[0]!.id });
    expect(dunya.meta.gonderiler).toHaveLength(1);
  });

  it("yayınlandığı hiç doğrulanamazsa üçüncü kez basmaz, yöneticiye sorar", async () => {
    const { paylasim, hedef } = await onayli(["instagram"]);
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "kopar", { kac: 9 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("belirsiz");
    expect(dunya.gunluk.filter((x) => x.endsWith("/media_publish"))).toHaveLength(2);
  });

  it("yayınla isteği hiç ulaşmadıysa aynı kapsayıcıyla yeniden dener", async () => {
    const { paylasim, hedef } = await onayli(["instagram"]);
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.meta.gonderiler).toHaveLength(1);
    expect(dunya.meta.kapsayicilar.size).toBe(1);
  });

  it("yeni kapsayıcı bir süre 'bulunamadı' derse ikincisini açmaz", async () => {
    const { paylasim, hedef } = await onayli(["instagram"]);
    dunya.ariza((i) => /\/1790\d+$/.test(i.yol), "yanit", { durum: 400, yanit: { error: { code: 100, error_subcode: 33, message: "does not exist" } }, kac: 2 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.meta.kapsayicilar.size).toBe(1);
  });

  it("sonucu alınamayan yayının bağlantısını sonraki kontrolde bulur", async () => {
    const { paylasim, hedef } = await onayli(["instagram"]);
    await sonuna(hedef.id, paylasim.surum);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ hariciKimlik: null, baglanti: null, uyari: "bağlantı yok" }).where(eq(sema.hedefler.id, hedef.id));
    await hedefiKontrolEt(hedef.id);
    const h = await hedefOku(hedef.id);
    expect(h).toMatchObject({ hariciKimlik: dunya.meta.gonderiler[0]!.id, uyari: null, istatistik: { izlenme: 900, begeni: 80, yorum: 4 } });
  });

  it("Meta jetonu geçersizse yeniden bağlamak gerektiğini söyler", async () => {
    dunya.meta.jeton = "EAAbaska";
    const { paylasim, hedef } = await onayli(["instagram"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("hata");
    expect(h.hata).toMatch(/jeton/);
  });
});

describe("Facebook", () => {
  it("dikey kısa videoyu Reels olarak yayınlar", async () => {
    const { video, paylasim, hedef } = await onayli(["facebook"]);
    const h = await sonuna(hedef.id, paylasim.surum);
    const [v] = [...dunya.meta.videolar.values()];
    expect(h).toMatchObject({ durum: "yayinda", hariciKimlik: v!.id, baglanti: `https://www.facebook.com/reel/${v!.id}/` });
    expect(v).toMatchObject({ tur: "reels", yayinSayisi: 1, metin: "Facebook metni\n\n#deneme" });
    expect(v!.veri.equals(video.veri)).toBe(true);
  });

  it("uzun ya da yatay videoyu sayfa videosu olarak parça parça gönderir", async () => {
    const { video, paylasim, hedef } = await onayli(["facebook"], { video: { sureSn: 200, genislik: 1920, yukseklik: 1080, boyut: 12 * 1024 * 1024 } });
    const h = await sonuna(hedef.id, paylasim.surum);
    const [v] = [...dunya.meta.videolar.values()];
    expect(h.durum).toBe("yayinda");
    expect(v).toMatchObject({ tur: "video", yayinSayisi: 1, metin: "Facebook metni\n\n#deneme" });
    expect(v!.veri.equals(video.veri)).toBe(true);
  });

  it.each(["reels", "video"] as const)("%s: bitir isteğinin yanıtı kaybolursa iki kez yayınlamaz", async (tur) => {
    const { paylasim, hedef } = await onayli(["facebook"], { video: tur === "video" ? { sureSn: 200 } : {} });
    dunya.ariza((i) => i.govde.toString("latin1").includes("upload_phase=finish"), "isle-kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect([...dunya.meta.videolar.values()].map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it("aktarım yarıda koparsa Facebook'un aldığı yerden sürer", async () => {
    const { video, paylasim, hedef } = await onayli(["facebook"]);
    dunya.ariza((i) => i.sunucu === "rupload.facebook.com", "isle-kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(dunya.meta.videolar.size).toBe(1);
    expect([...dunya.meta.videolar.values()][0]!.veri.equals(video.veri)).toBe(true);
  });
});

describe("Motorun kuralları", () => {
  it("aynı hedefi aynı anda çağıran beş zamanlayıcıdan yalnızca biri yayınlar", async () => {
    const { paylasim, hedef } = await onayli(["youtube"], { video: { boyut: 9 * 1024 * 1024 } });
    const s = await Promise.all(Array.from({ length: 5 }, () => hedefiYurut(hedef.id, paylasim.surum, 210_000)));
    expect(s.filter((x) => x.tur === "bitti")).toHaveLength(1);
    expect(s.filter((x) => x.tur === "bekle")).toHaveLength(4);
    expect(dunya.youtube.videolar).toHaveLength(1);
    expect(await hedefiYurut(hedef.id, paylasim.surum, 210_000)).toEqual({ tur: "bitti" });
  });

  it("yükleme sürerken gelen ikinci çağrı işe karışmaz", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "PUT" && /^bytes 0-/.test(String(i.basliklar["content-range"])), "gecik", { ms: 600 });
    const ilk = hedefiYurut(hedef.id, paylasim.surum, 210_000);
    await vi.waitFor(() => expect(dunya.gunluk.some((x) => x.startsWith("PUT www.googleapis.com"))).toBe(true));
    const once = dunya.gunluk.length;
    expect((await hedefiYurut(hedef.id, paylasim.surum, 210_000)).tur).toBe("bekle");
    expect(dunya.gunluk.length - once).toBeLessThanOrEqual(1);
    expect(await ilk).toEqual({ tur: "bitti" });
  });

  it("onaylanmamış, iptal edilmiş ya da değişmiş paylaşımı yayınlamaz", async () => {
    const video = await videoKoy(dunya);
    const { paylasim } = await paylasimOlustur({ videoId: video.id, hedefler: [{ hesapId: hesap.youtube.id, ...METIN.youtube }] }, CLAUDE);
    const hedefId = paylasim.hedefler[0]!.id;
    expect(await hedefiYurut(hedefId, paylasim.surum, 1)).toEqual({ tur: "yok" });
    const onay = await paylasimOnayla(paylasim.id, paylasim.surum);
    expect(await hedefiYurut(hedefId, paylasim.surum, 1)).toEqual({ tur: "yok" });
    const d = await paylasimGuncelle(paylasim.id, onay.surum, { hedefler: [{ hesapId: hesap.youtube.id, baslik: "Yeni başlık" }] }, CLAUDE);
    expect(d.paylasim.durum).toBe("onay_bekliyor");
    expect(await hedefiYurut(hedefId, onay.surum, 1)).toEqual({ tur: "yok" });
    expect(await hedefiYurut(hedefId, d.paylasim.surum, 1)).toEqual({ tur: "yok" });
    const iptal = await paylasimIptal(paylasim.id, BEN);
    expect(await hedefiYurut(hedefId, iptal.surum, 1)).toEqual({ tur: "yok" });
    expect(dunya.gunluk.filter((x) => x.includes("youtube"))).toEqual([]);
  });

  it("saatinden önce yayınlamaz", async () => {
    const video = await videoKoy(dunya);
    const zaman = new Date(Date.now() + 3_600_000);
    const { paylasim } = await paylasimOlustur({ videoId: video.id, zaman, hedefler: [{ hesapId: hesap.youtube.id, ...METIN.youtube }] }, CLAUDE);
    const onay = await paylasimOnayla(paylasim.id, paylasim.surum);
    const s = await hedefiYurut(onay.hedefler[0]!.id, onay.surum, 1000);
    expect(s.tur).toBe("bekle");
    expect((s as { saniye: number }).saniye).toBeGreaterThan(3500);
    expect(onay.genel).toBe("planlandi");
  });

  it("elle paylaşılan hesapta videoyu yöneticinin önüne koyar", async () => {
    const elle = await hesapKoy("tiktok", { hariciKimlik: "elle:deneme", baglantiTuru: "elle", erisim: null, yenileme: null, erisimBitis: null });
    const video = await videoKoy(dunya);
    const { paylasim } = await paylasimOlustur({ videoId: video.id, hedefler: [{ hesapId: elle.id, aciklama: "metin" }] }, CLAUDE);
    const onay = await paylasimOnayla(paylasim.id, paylasim.surum);
    const h = await sonuna(onay.hedefler[0]!.id, onay.surum);
    expect(h.durum).toBe("elle_bekliyor");
    const biten = await hedefiTamamla(h.id, "https://www.tiktok.com/@deneme/video/1");
    expect(biten.genel).toBe("yayinda");
    await hedefiKontrolEt(h.id);
    expect((await hedefOku(h.id)).durum).toBe("yayinda");
  });

  it("bir hesaptaki hata diğerlerini durdurmaz", async () => {
    const { paylasim } = await onayli(["youtube", "facebook"]);
    dunya.ariza((i) => i.yontem === "POST" && i.yol.includes("/upload/"), "yanit", { durum: 403, yanit: { error: { errors: [{ reason: "quotaExceeded" }] } }, kac: 9 });
    for (const h of paylasim.hedefler) await sonuna(h.id, paylasim.surum);
    const son = (await paylasimGetir(paylasim.id))!;
    expect(son.hedefler.map((h) => [h.platform, h.durum])).toEqual([
      ["youtube", "hata"],
      ["facebook", "yayinda"],
    ]);
    expect(son.genel).toBe("sorunlu");
  });

  it("kilit başkasına geçtiyse eski çalışan sonucu ezmez", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    const db = await veritabani();
    // Yükleme başlarken kilidi başka bir çalışan devralmış gibi yapılır.
    const asil = dunya.youtube.oturumlar.set.bind(dunya.youtube.oturumlar);
    dunya.youtube.oturumlar.set = (k, v) => {
      void db
        .update(sema.hedefler)
        .set({ kilit: "baskasi", kilitBitis: new Date(Date.now() + 60_000) })
        .where(and(eq(sema.hedefler.id, hedef.id)))
        .execute();
      return asil(k, v);
    };
    const s = await hedefiYurut(hedef.id, paylasim.surum, 210_000);
    expect(s).toEqual({ tur: "bekle", saniye: 60 });
    const h = await hedefOku(hedef.id);
    expect(h).toMatchObject({ kilit: "baskasi", durum: "yayinlaniyor", deneme: 0, hata: null });
  });

  it("saati geçmiş, hatalı bir paylaşımı düzenleyince yeniden sıraya koyar", async () => {
    const { paylasim, hedef } = await onayli(["youtube"]);
    dunya.ariza((i) => i.yontem === "POST" && i.yol.includes("/upload/"), "yanit", { durum: 400, yanit: { error: { errors: [{ reason: "invalidTitle" }] } } });
    expect((await sonuna(hedef.id, paylasim.surum)).durum).toBe("hata");
    const db = await veritabani();
    await db
      .update(sema.paylasimlar)
      .set({ onaylandi: new Date(Date.now() - 10 * 3_600_000) })
      .where(eq(sema.paylasimlar.id, paylasim.id));
    const y = await paylasimGuncelle(paylasim.id, paylasim.surum, { hedefler: [{ hesapId: hesap.youtube.id, baslik: "Düzeltilmiş başlık" }] }, BEN);
    expect(y.paylasim.durum).toBe("onaylandi");
    expect(baslatilan.at(-1)).toEqual({ id: paylasim.id, surum: y.paylasim.surum });
    expect((await sonuna(hedef.id, y.paylasim.surum)).durum).toBe("yayinda");
    expect((dunya.youtube.videolar[0]!.kaynak.snippet as { title: string }).title).toBe("Düzeltilmiş başlık");
  });
});
