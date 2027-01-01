import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hedef, Hesap } from "@/lib/db/sema";
import { EN_COK_GECIKME_MS, REDDEDILDI } from "@/lib/paylasim-durumu";
import type { HedefGirdisi, PaylasimTam } from "@/lib/paylasimlar";
import type { Platform } from "@/lib/platformlar/tipler";
import type { Istek, SahteDunya } from "./sahte/dunya";
import { dunyaKur, markaVeHesaplar, uygulamalariKur, videoKoy, yeniVeritabani } from "./sahte/kurulum";

/**
 * Yayının en tehlikeli anları: video platforma gitti ama yanıtı gelmedi, platform
 * sonradan vazgeçti, süreç yarıda öldü. Her durumda iki şey aranır: aynı video iki
 * kez yayınlanmasın, sonucu bilinmeyen yayın da "yayınlanamadı" diye gösterilmesin.
 *
 * Saat testin elindedir: beklemeler gerçek zaman yerine saati ileri alır.
 */
vi.mock("@/lib/platformlar/ortak", async (asil) => ({ ...(await asil<object>()), bekle: async (ms: number) => void vi.setSystemTime(Date.now() + ms) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: async () => true }));

const { paylasimOlustur, paylasimOnayla, paylasimGetir, paylasimGuncelle, paylasimIptal, paylasimlariGetir, hedefiYenidenDene, hedefiTamamla, paylastimiGeriAl, hedeftenVazgec, oncekiYayinlar } =
  await import("@/lib/paylasimlar");
const { hedefiYurut, hedefiKontrolEt } = await import("@/lib/yayin/motor");
const { supur } = await import("@/lib/yayin/supur");
const { formBilgisi } = await import("@/lib/paylasim-formu");

const DAKIKA = 60_000;
const CLAUDE = { kim: "claude" as const, istemci: "Claude" };
const BEN = { kim: "yonetici" as const };

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let hesap: Record<Platform, Hesap>;
beforeAll(async () => {
  kapat = await yeniVeritabani();
  await uygulamalariKur();
});
afterAll(() => kapat());
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  dunya = await dunyaKur();
  const db = await veritabani();
  await db.delete(sema.paylasimlar);
  await db.delete(sema.hesaplar);
  await db.delete(sema.markalar);
  hesap = (await markaVeHesaplar()).hesap;
});
afterEach(async () => {
  vi.useRealTimers();
  expect(dunya.ihlaller).toEqual([]);
  await dunya.durdur();
});

const METIN: Record<Platform, Omit<HedefGirdisi, "hesapId">> = {
  youtube: { baslik: "Deneme başlığı", aciklama: "Açıklama" },
  tiktok: { aciklama: "TikTok metni" },
  instagram: { aciklama: "Instagram metni" },
  facebook: { aciklama: "Facebook metni" },
};

async function onayli(platform: Platform, s: { video?: Parameters<typeof videoKoy>[1]; ek?: Partial<HedefGirdisi> } = {}) {
  const video = await videoKoy(dunya, s.video);
  const { paylasim } = await paylasimOlustur({ videoId: video.id, hedefler: [{ hesapId: hesap[platform].id, ...METIN[platform], ...s.ek }] }, CLAUDE);
  const onay = await paylasimOnayla(paylasim.id, paylasim.surum);
  return { video, paylasim: onay, hedef: onay.hedefler[0]! };
}

async function oku(id: string): Promise<Hedef> {
  const db = await veritabani();
  return (await db.select().from(sema.hedefler).where(eq(sema.hedefler.id, id)))[0]!;
}

/**
 * Zamanlayıcı gibi davranır: istenen süre kadar saati ileri alıp yeniden çağırır.
 * `enAz`: zamanlayıcının geç uyandığı uzun beklemeler (saatler süren işleme) için.
 */
async function sonuna(hedefId: string, surum: number, enAz = 0): Promise<Hedef & { gecen: number }> {
  const bas = Date.now();
  for (let i = 0; i < 100; i++) {
    const s = await hedefiYurut(hedefId, surum, 210_000);
    if (s.tur !== "bekle") return { ...(await oku(hedefId)), gecen: Date.now() - bas };
    vi.setSystemTime(Date.now() + Math.max(s.saniye * 1000, enAz));
  }
  throw new Error("Yayın bitmedi");
}

const bitir = (i: Istek) => i.yontem === "POST" && i.govde.toString("latin1").includes("upload_phase=finish");
const facebookVideolari = () => [...dunya.meta.videolar.values()];
const UZUN = { genislik: 1920, yukseklik: 1080, sureSn: 300 };

/** Video platforma gitmiş olabilir: "yayınlanamadı" denmez, kararı yönetici verir. */
async function yoneticideBekliyor(h: Hedef) {
  expect(h).toMatchObject({ durum: "belirsiz", sonraki: null, kilit: null });
  expect(h.hata).toMatch(/Hesabına bak|Sayfana bak|Kanalına bak|profiline bak/);
  const p = (await paylasimGetir(h.paylasimId))!;
  expect(p.genel).toBe("sorunlu");
  await expect(hedefiYenidenDene(h.id, CLAUDE)).rejects.toThrow(/yönetici/);
  await expect(paylasimGuncelle(p.id, p.surum, { hedefler: [{ hesapId: h.hesapId, baslik: "Yeni", aciklama: "Yeni metin" }] }, BEN)).rejects.toThrow();
}

describe("Facebook yayınla isteği", () => {
  it.each<[string, Parameters<typeof videoKoy>[1], () => void]>([
    ["Reels, bağlantı koptu", {}, () => dunya.ariza(bitir, "kopar")],
    ["Reels, HTTP 500", {}, () => dunya.ariza(bitir, "yanit", { durum: 500, yanit: { error: { code: 1, message: "An unknown error occurred" } } })],
    ["Reels, 'tamam' dedi ama hiçbir şey başlatmadı", {}, () => void (dunya.meta.bosTamam = 1)],
    ["uzun video, geçici hata", UZUN, () => dunya.ariza(bitir, "yanit", { durum: 500, yanit: { error: { code: 2, message: "Service temporarily unavailable", is_transient: true } } })],
  ])("ulaşmadıysa on dakika bekleyip bir kez daha gönderir (%s)", async (_ad, video, ariza) => {
    const { paylasim, hedef } = await onayli("facebook", { video });
    ariza();
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(h.gecen).toBeGreaterThanOrEqual(10 * DAKIKA);
    expect(h.gecen).toBeLessThan(15 * DAKIKA);
    expect(facebookVideolari().map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it("iki kez ulaşmazsa üçüncüyü göndermez, yöneticiye sorar", async () => {
    dunya.meta.bosTamam = 9;
    const { paylasim, hedef } = await onayli("facebook");
    const h = await sonuna(hedef.id, paylasim.surum);
    await yoneticideBekliyor(h);
    expect(dunya.meta.bosTamam).toBe(7);
  });

  it("Facebook videoyu işlerken bekler, ikinci istek göndermez", async () => {
    dunya.meta.islemeSorgusu = 60;
    const { paylasim, hedef } = await onayli("facebook");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(h.gecen).toBeGreaterThan(10 * DAKIKA);
    expect(facebookVideolari().map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it("işleme hiç bitmezse altı saat sonra yöneticiye sorar", async () => {
    dunya.meta.islemeSorgusu = Infinity;
    const { paylasim, hedef } = await onayli("facebook");
    const h = await sonuna(hedef.id, paylasim.surum, 20 * DAKIKA);
    await yoneticideBekliyor(h);
    expect(h.gecen).toBeGreaterThanOrEqual(6 * 60 * DAKIKA);
    expect(h.gecen).toBeLessThan(6.5 * 60 * DAKIKA);
    expect(facebookVideolari().map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it.each(["isleme", "yayin", "belge"] as const)("Facebook videoyu geri çevirirse söyler ve nedenini saklar (%s)", async (asama) => {
    dunya.meta.geriCeviren = asama;
    dunya.meta.islemeSorgusu = 1;
    const { paylasim, hedef } = await onayli("facebook");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "hata", deneme: 1, adim: {} });
    expect(h.hata).not.toMatch(/Resolution/);
    expect(h.hataTeknik).toMatch(/Resolution too low/);
  });

  it("yayınlandı ama ne yanıt ne durum alınabildiyse 'yayınlanamadı' demez", async () => {
    const { paylasim, hedef } = await onayli("facebook");
    dunya.ariza(bitir, "isle-kopar");
    dunya.ariza((i) => i.yontem === "GET" && /\/v27\.0\/5500\d+$/.test(i.yol), "yanit", { durum: 500, yanit: { error: { code: 2, message: "Service temporarily unavailable" } }, kac: 99 });
    const h = await sonuna(hedef.id, paylasim.surum);
    await yoneticideBekliyor(h);
    expect(h.hataTeknik).toMatch(/temporarily unavailable/);
    expect(facebookVideolari().map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it("kesin retten sonra temiz başlar", async () => {
    const { paylasim, hedef } = await onayli("facebook");
    dunya.ariza(bitir, "yanit", { durum: 400, yanit: { error: { code: 100, message: "Invalid parameter" } } });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("hata");
    expect(h.adim).not.toHaveProperty("gitti");
    const yeni = await hedefiYenidenDene(h.id, CLAUDE);
    expect((await sonuna(h.id, yeni.surum)).durum).toBe("yayinda");
    expect(facebookVideolari().map((v) => v.yayinSayisi)).toEqual([1]);
  });

  it("uzun video yarıda kalınca Facebook'un istediği parçadan sürer", async () => {
    const { video, paylasim, hedef } = await onayli("facebook", { video: { ...UZUN, boyut: 14 * 1024 * 1024 } });
    let parca = 0;
    dunya.ariza((i) => i.sunucu === "graph-video.facebook.com" && i.govde.includes("video_file_chunk") && ++parca === 2, "kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("yayinda");
    expect(facebookVideolari()[0]!.veri.equals(video.veri)).toBe(true);
  });
});

describe("Instagram", () => {
  const listeyeBak = (i: Istek) => i.yontem === "GET" && i.yol.endsWith("/178400/media");

  it("yayınlandı ama hesaba bakılamıyorsa 'yayınlanamadı' demez", async () => {
    const { paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "isle-kopar");
    dunya.ariza(listeyeBak, "yanit", { durum: 500, yanit: { error: { code: 2, message: "Service temporarily unavailable" } }, kac: 99 });
    await yoneticideBekliyor(await sonuna(hedef.id, paylasim.surum));
    expect(dunya.meta.gonderiler).toHaveLength(1);
  });

  it("iptal edilse bile aynı video yeniden hazırlanınca çıkmış olabileceğini söyler", async () => {
    const { video, paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "isle-kopar");
    dunya.ariza(listeyeBak, "yanit", { durum: 500, yanit: { error: { code: 2 } }, kac: 99 });
    await sonuna(hedef.id, paylasim.surum);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "iptal" }).where(eq(sema.hedefler.id, hedef.id));
    const yine = () => paylasimOlustur({ videoId: video.id, hedefler: [{ hesapId: hesap.instagram.id, aciklama: "Yeni" }] }, CLAUDE);
    await expect(yine()).rejects.toThrow(/yayınlanmış olabilir.*tekrar_izni/);
  });

  it("vazgeçilen hesap aynı paylaşıma geri eklenirken video çıkmış olabileceği söylenir; iz hiçbir yolda kaybolmaz", async () => {
    const { video, paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "isle-kopar");
    dunya.ariza(listeyeBak, "yanit", { durum: 500, yanit: { error: { code: 2 } }, kac: 99 });
    await sonuna(hedef.id, paylasim.surum);
    dunya.arizalariSil();
    const ig = { hesapId: hesap.instagram.id, ...METIN.instagram };
    const ekli = (await paylasimGuncelle(paylasim.id, paylasim.surum, { hedefler: [{ hesapId: hesap.facebook.id, ...METIN.facebook }] }, BEN)).paylasim;
    const v = await hedeftenVazgec(hedef.id);
    expect(v.surum).toBe(ekli.surum + 1);

    // Panelin formu uyarıyı gösterir ve izni yöneticinin seçimiyle gönderir.
    const onceki = async (p?: PaylasimTam) => (await formBilgisi({ video, paylasim: p })).hesaplar.find((h) => h.id === hesap.instagram.id)!.onceki;
    expect([await onceki(), await onceki(v)]).toEqual(Array(2).fill("Bu video buraya gönderildi, yayınlanmış olabilir"));

    for (const kim of [CLAUDE, BEN]) await expect(paylasimGuncelle(v.id, v.surum, { hedefler: [ig] }, kim)).rejects.toThrow(/yayınlanmış olabilir/);
    await expect(paylasimGuncelle(v.id, v.surum, { videoId: (await videoKoy(dunya)).id }, BEN)).rejects.toThrow(/değiştirilemez/);
    const e = await paylasimGuncelle(v.id, v.surum, { hedefler: [ig], tekrarIzni: true }, CLAUDE);
    expect(e.uyarilar.join()).toMatch(/Instagram.*yayınlanmış olabilir/);
    const kart = async (p: PaylasimTam) => [...(await oncekiYayinlar([p], "Europe/Istanbul")).values()].join();
    expect(await kart(e.paylasim)).toMatch(/Instagram.*yayınlanmış olabilir/);

    // Metin yeniden değişse, hesap çıkarılsa da iz durur.
    const m = (await paylasimGuncelle(v.id, e.paylasim.surum, { hedefler: [{ ...ig, aciklama: "Başka" }] }, CLAUDE)).paylasim;
    expect(await kart(m)).toMatch(/yayınlanmış olabilir/);
    await paylasimGuncelle(v.id, m.surum, { cikar: [hesap.instagram.id] }, CLAUDE);
    await expect(paylasimOlustur({ videoId: video.id, hedefler: [ig] }, CLAUDE)).rejects.toThrow(/yayınlanmış olabilir/);
    expect(dunya.meta.gonderiler).toHaveLength(1);
  });

  it("yayınla isteğinden sonra hazırlık hiç bitmiyor görünürse ikinci kez yayınlamaz, yöneticiye sorar", async () => {
    const { paylasim, hedef } = await onayli("instagram");
    let basildi = false;
    dunya.ariza((i) => i.yol.endsWith("/media_publish") && (basildi = true), "isle-kopar");
    dunya.ariza((i) => basildi && listeyeBak(i), "yanit", { durum: 200, yanit: { data: [] }, kac: 9999 });
    dunya.ariza((i) => basildi && /\/v27\.0\/1790\d+$/.test(i.yol), "yanit", { durum: 200, yanit: { id: "x", status_code: "IN_PROGRESS" }, kac: 9999 });
    await yoneticideBekliyor(await sonuna(hedef.id, paylasim.surum, DAKIKA));
    expect(dunya.meta.gonderiler).toHaveLength(1);
    expect(dunya.meta.kapsayicilar.size).toBe(1);
  });

  it.each(["2207032", "2207053", "2207076", "2207082"])("anlık işleme sorununda (%s) yeni kapsayıcıyla yeniden dener", async (kod) => {
    const { paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.yontem === "GET" && /\/v27\.0\/1790\d+$/.test(i.yol), "yanit", {
      durum: 200,
      yanit: { id: "x", status_code: "ERROR", status: `Error: Media upload has failed with error code ${kod}` },
    });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", deneme: 1 });
    expect(dunya.meta.kapsayicilar.size).toBe(2);
    expect(dunya.meta.gonderiler).toHaveLength(1);
  });

  it("dosya gönderilirken kapsayıcının ömrü dolarsa yenisini açar", async () => {
    dunya.meta.adrestenCeker = false;
    const { video, paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.sunucu === "rupload.facebook.com", "yanit", { durum: 500, yanit: { debug_info: { retriable: true, message: "Service unavailable" } }, kac: 4 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("hata");
    vi.setSystemTime(Date.now() + 25 * 60 * DAKIKA);
    dunya.meta.kapsayicilar.clear();
    const p = await hedefiYenidenDene(hedef.id, BEN);
    expect((await sonuna(hedef.id, p.surum)).durum).toBe("yayinda");
    expect(dunya.meta.gonderiler.map((g) => g.kapsayici.veri.equals(video.veri))).toEqual([true]);
  });

  it("istenmeyen içerik reddinde video çıkmış olabileceği için yöneticiye sorar", async () => {
    const { paylasim, hedef } = await onayli("instagram");
    dunya.ariza((i) => i.yol.endsWith("/media_publish"), "yanit", { durum: 400, yanit: { error: { code: 4, error_subcode: 2207051, message: "We restrict certain activity" } } });
    await yoneticideBekliyor(await sonuna(hedef.id, paylasim.surum));
  });
});

describe("TikTok", () => {
  it("'Paylaştım' geri alınınca taslak yeniden sorulur; telefondan paylaşıldığı yine öğrenilir", async () => {
    const { paylasim, hedef } = await onayli("tiktok");
    const ilk = await sonuna(hedef.id, paylasim.surum);
    expect(ilk.durum).toBe("gelen_kutusunda");
    vi.setSystemTime(Date.now() + 5 * DAKIKA);
    await hedefiTamamla(hedef.id);
    await paylastimiGeriAl(hedef.id);
    const h = await oku(hedef.id);
    expect([h.durum, h.bitti]).toEqual(["gelen_kutusunda", ilk.bitti]);
    dunya.tiktok.gonderiler[0]!.durum = "PUBLISH_COMPLETE";
    await supur({ gunluk: true });
    expect((await oku(hedef.id)).durum).toBe("yayinda");
  });

  const sonParca = (i: Istek) =>
    i.sunucu === "open-upload.tiktokapis.com" &&
    /-(\d+)\/(\d+)$/
      .exec(String(i.basliklar["content-range"]))!
      .slice(1)
      .map(Number)
      .reduce((a, b) => b - a) === 1;
  const biten = () => dunya.tiktok.gonderiler.filter((g) => g.durum === "SEND_TO_USER_INBOX" || g.durum === "PUBLISH_COMPLETE");

  it.each(["taslak", "dogrudan"] as const)("son parçanın yanıtı kaybolursa ikinci kez göndermez (%s)", async (mod) => {
    const db = await veritabani();
    await db
      .update(sema.hesaplar)
      .set({ kapsamlar: ["user.info.basic", "video.upload", "video.publish"] })
      .where(eq(sema.hesaplar.id, hesap.tiktok.id));
    const { paylasim, hedef } = await onayli("tiktok", { ek: { ayarlar: { mod, gizlilik: "PUBLIC_TO_EVERYONE" } } });
    dunya.ariza(sonParca, "isle-kopar");
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe(mod === "taslak" ? "gelen_kutusunda" : "yayinda");
    expect(biten()).toHaveLength(1);
  });

  it("süreç son parçadan hemen sonra ölürse ikinci taslak bırakmaz", async () => {
    const { paylasim, hedef } = await onayli("tiktok");
    dunya.ariza(sonParca, "gecik", { ms: 400 });
    const olen = hedefiYurut(hedef.id, paylasim.surum, 210_000);
    await vi.waitFor(() => expect(dunya.gunluk.some((x) => x.startsWith("PUT open-upload"))).toBe(true));
    const db = await veritabani();
    await db.update(sema.hedefler).set({ kilit: null, kilitBitis: null }).where(eq(sema.hedefler.id, hedef.id));
    await olen;
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    expect(biten()).toHaveLength(1);
  });

  it("parça sunucu hatası alırsa aynı yüklemede kaldığı yerden sürer", async () => {
    const { video, paylasim, hedef } = await onayli("tiktok", { video: { boyut: 70_000_000 } });
    dunya.ariza((i) => /^bytes 20000000-/.test(String(i.basliklar["content-range"])), "yanit", { durum: 502 });
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    expect(dunya.tiktok.gonderiler).toHaveLength(1);
    expect(dunya.tiktok.gonderiler[0]!.veri.equals(video.veri)).toBe(true);
  });

  it("yükleme adresinin süresi dolduysa baştan başlar; yarım taslak kimseye görünmez", async () => {
    const { paylasim, hedef } = await onayli("tiktok", { video: { boyut: 70_000_000 } });
    dunya.ariza((i) => /^bytes 20000000-/.test(String(i.basliklar["content-range"])), "yanit", { durum: 502 });
    await hedefiYurut(hedef.id, paylasim.surum, 210_000);
    vi.setSystemTime(Date.now() + 2 * 60 * DAKIKA);
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h.durum).toBe("gelen_kutusunda");
    expect(biten()).toHaveLength(1);
  });

  it("işleme hiç bitmezse altı saat sonra yöneticiye sorar", async () => {
    dunya.tiktok.sonDurum = "PROCESSING_UPLOAD";
    const { paylasim, hedef } = await onayli("tiktok");
    const h = await sonuna(hedef.id, paylasim.surum, 20 * DAKIKA);
    await yoneticideBekliyor(h);
    expect(h.gecen).toBeGreaterThanOrEqual(6 * 60 * DAKIKA);
    expect(dunya.tiktok.gonderiler).toHaveLength(1);
  });
});

describe("YouTube", () => {
  it("video yüklendi ama sonuç hiç alınamadıysa ikinci kez yüklemez", async () => {
    const { paylasim, hedef } = await onayli("youtube");
    dunya.ariza((i) => i.yontem === "PUT" && i.govde.byteLength > 0, "isle-kopar");
    dunya.ariza((i) => i.yontem === "PUT" && dunya.youtube.videolar.length > 0, "yanit", {
      durum: 503,
      yanit: { error: { code: 503, message: "backend", errors: [{ reason: "backendError" }] } },
      kac: 99,
    });
    await yoneticideBekliyor(await sonuna(hedef.id, paylasim.surum));
    expect(dunya.youtube.videolar).toHaveLength(1);
  });

  it("sonradan geri çevrilen videoyu yayında göstermez, aynı dosyayı Claude'a yeniden denetmez", async () => {
    const { paylasim, hedef } = await onayli("youtube");
    expect((await sonuna(hedef.id, paylasim.surum)).durum).toBe("yayinda");
    dunya.youtube.yuklemeDurumu = "rejected";
    dunya.youtube.redNedeni = "duplicate";
    await hedefiKontrolEt(hedef.id);
    const h = await oku(hedef.id);
    expect(h).toMatchObject({ durum: "hata", hataKodu: REDDEDILDI, hariciKimlik: null, baglanti: null, bitti: null, istatistik: null, adim: { ret: true } });
    expect(h.hata).toMatch(/yayına koymadı/);
    expect((await paylasimlariGetir({ gorunum: "senden_beklenen" })).map((p) => p.id)).toEqual([paylasim.id]);
    await expect(hedefiYenidenDene(h.id, CLAUDE)).rejects.toThrow(/aynı dosya/);
  });

  it("yalnızca özellikle seçilmiş kapağı gönderir", async () => {
    const db = await veritabani();
    const kendiliginden = await onayli("youtube", { video: { kapak: true } });
    await sonuna(kendiliginden.hedef.id, kendiliginden.paylasim.surum);
    expect(dunya.youtube.kapaklar.size).toBe(0);
    const secilen = await onayli("youtube", { video: { kapak: true } });
    await db.update(sema.videolar).set({ kapakSecildi: true }).where(eq(sema.videolar.id, secilen.video.id));
    const h = await sonuna(secilen.hedef.id, secilen.paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", uyari: null });
    expect([...dunya.youtube.kapaklar.keys()]).toEqual([h.hariciKimlik]);
  });

  it("kapağın konamaması yayını başarısız saymaz; uyarı sonraki kontrolde kaybolmaz", async () => {
    dunya.youtube.kapakIzni = false;
    const { video, paylasim, hedef } = await onayli("youtube", { video: { kapak: true } });
    const db = await veritabani();
    await db.update(sema.videolar).set({ kapakSecildi: true }).where(eq(sema.videolar.id, video.id));
    const h = await sonuna(hedef.id, paylasim.surum);
    expect(h).toMatchObject({ durum: "yayinda", uyariGoruldu: false });
    expect(h.uyari).toMatch(/youtube\.com\/verify/);
    await db.update(sema.hedefler).set({ uyariGoruldu: true }).where(eq(sema.hedefler.id, hedef.id));
    await hedefiKontrolEt(hedef.id);
    expect(await oku(hedef.id)).toMatchObject({ durum: "yayinda", uyari: h.uyari, uyariGoruldu: true });
  });
});

describe("Claude'un yeniden denemesi", () => {
  it("saati çoktan geçmiş paylaşımı habersiz yayınlamaz", async () => {
    const { paylasim, hedef } = await onayli("youtube");
    dunya.ariza((i) => i.yontem === "POST" && i.yol.includes("/upload/"), "yanit", { durum: 400, yanit: { error: { errors: [{ reason: "invalidTitle" }] } } });
    expect((await sonuna(hedef.id, paylasim.surum)).durum).toBe("hata");
    vi.setSystemTime(Date.now() + EN_COK_GECIKME_MS + DAKIKA);
    await expect(hedefiYenidenDene(hedef.id, CLAUDE)).rejects.toThrow(/yönetici panelden/);
    const p = await hedefiYenidenDene(hedef.id, BEN);
    expect((await sonuna(hedef.id, p.surum)).durum).toBe("yayinda");
  });

  it("yanlışlıkla iptal edilmiş yayın sırasında yeni iş başlatmaz", async () => {
    const { paylasim, hedef } = await onayli("youtube");
    await paylasimIptal(paylasim.id, BEN);
    await expect(hedefiYenidenDene(hedef.id, CLAUDE)).rejects.toThrow();
    expect(dunya.youtube.videolar).toHaveLength(0);
  });
});
