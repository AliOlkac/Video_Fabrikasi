import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, sahteMp4, videoKoy, yeniVeritabani } from "./sahte/kurulum";

// Dış adres indirmesinde yalnızca "internete çıkma" kısmı taklit edilir; akış gerçektir.
let disari: Server;
vi.mock("@/lib/guvenlik/guvenli-indir", async (asil) => {
  const { request } = await import("node:http");
  return {
    ...(await asil<object>()),
    guvenliGet: (adres: string) =>
      new Promise((tamam, ret) => {
        const u = new URL(adres);
        request({ host: "127.0.0.1", port: (disari.address() as AddressInfo).port, path: u.pathname + u.search, headers: { "x-sunucu": u.hostname } }, (y) =>
          tamam({ durum: y.statusCode, basliklar: y.headers, govde: y, url: u }),
        )
          .on("error", ret)
          .end();
      }),
  };
});
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 0, yayiniBaslat: async () => true }));

const V = await import("@/lib/videolar");
const { yuklemeAdresi } = await import("@/lib/depo");
const { EN_BUYUK_VIDEO, MB } = await import("@/lib/boyut");
const { ayarOku, ayarYaz } = await import("@/lib/ayarlar");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let sunulan: (yol: string, baslik: Record<string, unknown>) => { durum?: number; tur?: string; govde?: Buffer; boy?: number; boysuz?: boolean; kes?: number; beklet?: boolean };
const CLAUDE = { kim: "claude" as const };

beforeAll(async () => {
  kapat = await yeniVeritabani();
  dunya = await dunyaKur();
  disari = createServer((req, res) => {
    const s = sunulan(req.url!, req.headers);
    const govde = s.govde ?? Buffer.from("");
    res.writeHead(s.durum ?? 200, { ...(s.tur ? { "content-type": s.tur } : {}), ...(s.boysuz ? {} : { "content-length": s.boy ?? govde.byteLength }) });
    if (s.beklet) res.write(govde.subarray(0, 2_000));
    else if (s.kes) {
      res.write(govde.subarray(0, s.kes));
      setTimeout(() => res.socket?.destroy(), 50);
    } else res.end(govde);
  });
  await new Promise<void>((r) => disari.listen(0, "127.0.0.1", r));
});
afterAll(async () => {
  disari.closeAllConnections();
  disari.close();
  await dunya.durdur();
  await kapat();
});
beforeEach(async () => {
  const db = await veritabani();
  await db.delete(sema.paylasimlar);
  await db.delete(sema.videolar);
  await db.delete(sema.hesaplar);
  dunya.depo.clear();
});

describe("süreli adresle yükleme (Claude ve panel)", () => {
  it("dosya gelince süresini ve boyutunu okuyup kullanıma açar", async () => {
    const yer = await V.yuklemeYeriAc({ ad: "Yeni video.mp4", kaynak: "claude", tur: "video/mp4" }, 30);
    expect(yer).toMatchObject({ ad: "Yeni video", durum: "yukleniyor" });
    expect((await V.yuklemeyiTamamla(yer.id, CLAUDE)).durum).toBe("yukleniyor");
    const { adres } = await yuklemeAdresi(yer.dosyaYolu, yer.tur, EN_BUYUK_VIDEO, 30);
    const veri = sahteMp4({ sureSn: 42.5, boyut: 200_000 });
    const gonder = (tur: string) => fetch(adres, { method: "PUT", headers: { "content-type": tur, "x-content-type": tur }, body: new Uint8Array(veri) });
    expect((await gonder("text/html")).status).toBe(400);
    expect((await gonder("video/mp4")).status).toBe(200);
    // Aynı adres ikinci kez kullanılıp onaylanan videonun üstüne yazılamaz.
    expect((await gonder("video/mp4")).status).toBe(400);
    await V.bekleyenYuklemeleriTamamla(CLAUDE);
    const v = (await V.videoGetir(yer.id))!;
    expect(v).toMatchObject({ durum: "hazir", sureSn: 42.5, genislik: 1080, yukseklik: 1920, boyut: veri.byteLength, yuklemeBitis: null });
  });

  it("video olmayan dosyayı reddeder ve depodan siler", async () => {
    const yer = await V.yuklemeYeriAc({ ad: "Sahte", kaynak: "claude" }, 30);
    dunya.dosyaKoy(yer.dosyaYolu, Buffer.from("<html>merhaba</html>".repeat(50)));
    const v = await V.yuklemeyiTamamla(yer.id, CLAUDE);
    expect(v.durum).toBe("hata");
    expect(v.hata).toMatch(/geçerli bir MP4/);
    expect(dunya.depo.size).toBe(0);
  });

  it("süresi çoktan geçmiş yüklemeyi kapatır, sınırı ve türü denetler", async () => {
    const yer = await V.yuklemeYeriAc({ ad: "Yarım", kaynak: "panel" }, 30);
    const db = await veritabani();
    await db
      .update(sema.videolar)
      .set({ yuklemeBitis: new Date(Date.now() - 2 * 3_600_000) })
      .where(eq(sema.videolar.id, yer.id));
    expect(await V.yuklemeyiTamamla(yer.id, CLAUDE)).toMatchObject({ durum: "hata", hata: "Yükleme tamamlanmadı." });
    await expect(V.yuklemeYeriAc({ ad: "x", kaynak: "panel", tur: "video/webm" }, 1)).rejects.toThrow(/MP4 ve MOV/);
    await expect(V.yuklemeYeriAc({ ad: "x", kaynak: "panel", boyut: EN_BUYUK_VIDEO + 1 }, 1)).rejects.toThrow(/en fazla/);
    await expect(V.yuklemeYeriAc({ ad: " .mp4", kaynak: "panel" }, 1)).rejects.toThrow(/bir ad ver/);
  });
});

describe("depo sınırı", () => {
  const yerAc = (boyut?: number, ad = "x") => V.yuklemeYeriAc({ ad, kaynak: "panel", boyut }, 30);
  const boyutla = async (id: string, y: Partial<typeof sema.videolar.$inferInsert>) => (await veritabani()).update(sema.videolar).set(y).where(eq(sema.videolar.id, id));

  it("videoları, kapakları ve süren yüklemeleri sayar; sığmayanı nedenini söyleyerek reddeder", async () => {
    const v = await videoKoy(dunya);
    await boyutla(v.id, { boyut: 500 * MB, kapakBoyut: 1 * MB, karelerBoyut: 1 * MB });
    const suren = await yerAc(300 * MB);
    expect(suren.enBuyuk).toBe(498 * MB);
    expect(await V.depoKullanimi()).toEqual({ bayt: 502 * MB, bekleyen: 300 * MB, adet: 1, sinir: 1000 * MB });
    await expect(yerAc(300 * MB)).rejects.toThrow("Video deposunda bu videoya (300 MB) yer yok. Toplam 1 GB, dolu olan 802 MB (şu anda yüklenenler dahil).");
    expect((await yerAc(190 * MB)).durum).toBe("yukleniyor");
  });

  it("aynı anda gelen iki yükleme kalan yeri birlikte kapamaz", async () => {
    const sonuc = await Promise.allSettled([1, 2, 3, 4].map(() => yerAc(600 * MB)));
    expect(sonuc.filter((s) => s.status === "fulfilled")).toHaveLength(1);
  });

  it("vazgeçilen ya da bir saattir bitmeyen yükleme yer tutmaz", async () => {
    const a = await yerAc(900 * MB);
    await expect(yerAc(900 * MB)).rejects.toThrow(/yer yok/);
    await V.yuklemedenVazgec(a.id);
    expect(await V.videoGetir(a.id)).toBeNull();
    const b = await yerAc(900 * MB);
    await boyutla(b.id, { olusturuldu: new Date(Date.now() - 61 * 60_000) });
    expect((await yerAc(900 * MB)).id).toBeTruthy();
    // Kullanıma hazır video bu yolla silinemez.
    const hazir = await videoKoy(dunya);
    await V.yuklemedenVazgec(hazir.id);
    expect((await V.videoGetir(hazir.id))!.durum).toBe("hazir");
  });

  it("Vercel planı büyüyünce sınır Ayarlar'dan artar", async () => {
    const v = await videoKoy(dunya);
    await boyutla(v.id, { boyut: 1000 * MB });
    await expect(yerAc(100 * MB)).rejects.toThrow(/yer yok/);
    await ayarYaz("depoSiniriGb", 5);
    expect((await yerAc(100 * MB)).enBuyuk).toBe(EN_BUYUK_VIDEO);
    await ayarYaz("depoSiniriGb", 1);
  });

  it("yükleme adresi kalan yerden büyük dosyayı almaz", async () => {
    const v = await videoKoy(dunya);
    await boyutla(v.id, { boyut: 999 * MB - 150_000 });
    const yer = await yerAc(100_000);
    const { adres } = await yuklemeAdresi(yer.dosyaYolu, yer.tur, yer.enBuyuk, 30);
    const gonder = (boyut: number) => fetch(adres, { method: "PUT", headers: { "content-type": yer.tur, "x-content-type": yer.tur }, body: new Uint8Array(sahteMp4({ boyut })) });
    expect((await gonder(1_300_000)).status).toBe(400);
    expect((await gonder(100_000)).status).toBe(200);
  });

  it("boyutunu söylemeyen adres kalan yeri aşınca durdurulur", async () => {
    const v = await videoKoy(dunya);
    await boyutla(v.id, { boyut: 997 * MB });
    sunulan = () => ({ tur: "video/mp4", govde: sahteMp4({ boyut: 6 * MB }), boysuz: true });
    const { bitis } = await V.adrestenEkle({ ad: "Büyük", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE);
    await expect(bitis).rejects.toThrow(/yetecek yer kalmadı/);
    // Boyutunu söyleyen dosya hiç indirilmeden geri çevrilir.
    sunulan = () => ({ tur: "video/mp4", govde: sahteMp4({ boyut: 6 * MB }) });
    await expect(V.adrestenEkle({ ad: "Büyük", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE)).rejects.toThrow(/bu videoya \(6 MB\) yer yok/);
  });
});

describe("aylık indirme", () => {
  it("panelin kendi yayınladığı her hesap dosyayı bir kez okur; elle paylaşılan ve eski yayın sayılmaz", async () => {
    const { aylikIndirme } = await import("@/lib/videolar");
    const { ayarYaz } = await import("@/lib/ayarlar");
    const db = await veritabani();
    const v = await videoKoy(dunya);
    await db.update(sema.videolar).set({ boyut: 50_000_000 }).where(eq(sema.videolar.id, v.id));
    const hesaplar = [await hesapKoy("youtube"), await hesapKoy("facebook"), await hesapKoy("instagram"), await hesapKoy("tiktok")];
    await db.update(sema.hesaplar).set({ baglantiTuru: "elle" }).where(eq(sema.hesaplar.id, hesaplar[3]!.id));
    await db.insert(sema.paylasimlar).values({ id: "pay_ind", videoId: v.id, durum: "onaylandi", olusturan: "claude", ad: "x" });
    const basladi = [new Date(), new Date(), new Date(Date.now() - 40 * 86_400_000), new Date()];
    await db.insert(sema.hedefler).values(hesaplar.map((h, i) => ({ id: `hdf_i${i}`, paylasimId: "pay_ind", hesapId: h.id, platform: h.platform, durum: "yayinda" as const, basladi: basladi[i] })));
    expect(await aylikIndirme()).toBe(100_000_000);
    await ayarYaz("depoSiniriGb", 10);
    expect(await aylikIndirme()).toBeNull();
    await ayarYaz("depoSiniriGb", 1);
  });
});

describe("depo arızası", () => {
  const arizala = (durum: number, code: string, message?: string) => dunya.ariza((i) => i.sunucu === "blob", "yanit", { durum, yanit: { error: { code, message } }, kac: 20 });
  afterEach(() => dunya.arizalariSil());

  it("çalışan depoda sorun bulmaz ve iz bırakmaz", async () => {
    expect(await V.depoyuKontrolEt()).toBeNull();
    expect(dunya.depo.size).toBe(0);
  });

  it("sayfa açılırken yalnızca sorar; bilinen bir sorun varsa yazarak dener", async () => {
    const yazma = () => dunya.gunluk.filter((x) => x.startsWith("PUT blob")).length;
    const once = yazma();
    expect(await V.depoyuKontrolEt({ hizli: true })).toBeNull();
    expect(yazma()).toBe(once);
    arizala(403, "store_suspended");
    expect(await V.depoyuKontrolEt({ hizli: true })).toMatch(/durdurmuş/);
    dunya.arizalariSil();
    // Silinen depo okumaya "yok" der: sorun kayıtlıyken gerçekten yazılabildiği görülmeden kapanmaz.
    expect(await V.depoyuKontrolEt({ hizli: true })).toBeNull();
    expect(yazma()).toBe(once + 1);
  });

  it.each([
    [403, "store_suspended", undefined, /durdurmuş.*30 gün/],
    [404, "store_not_found", undefined, /bulunamadı.*projeye bağla/],
    [403, "forbidden", undefined, /izni yok/],
    [400, "bad_request", "Cannot use public access on a private store", /Private açılmış.*Public olan yeni/],
  ])("%s %s: ne yapılacağını söyler", async (durum, kod, mesaj, beklenen) => {
    arizala(durum, kod, mesaj);
    expect(await V.depoyuKontrolEt()).toMatch(beklenen);
    expect(await ayarOku("depoSorunu")).toMatch(beklenen);
    dunya.arizalariSil();
    expect(await V.depoyuKontrolEt()).toBeNull();
    expect(await ayarOku("depoSorunu")).toBeNull();
  });

  it("yanıt vermeyen depo teknik hata göstermez", async () => {
    vi.stubEnv("VERCEL_BLOB_RETRIES", "0");
    arizala(503, "service_unavailable");
    expect(await V.depoyuKontrolEt()).toMatch(/yanıt vermiyor/);
    vi.unstubAllEnvs();
    await ayarYaz("depoSorunu", null);
  });

  it("adresten eklemede de asıl neden yazılır", async () => {
    arizala(403, "store_suspended");
    sunulan = () => ({ tur: "video/mp4", govde: sahteMp4() });
    const { kayit, bitis } = await V.adrestenEkle({ ad: "x", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE);
    await expect(bitis).rejects.toThrow(/durdurmuş/);
    expect((await V.videoGetir(kayit.id))!.hata).toMatch(/durdurmuş/);
  });
});

describe("internet adresinden ekleme", () => {
  it("videoyu akıtarak kopyalar", async () => {
    const veri = sahteMp4({ boyut: 17 * 1024 * 1024 });
    sunulan = () => ({ tur: "video/mp4", govde: veri });
    const { kayit, bitis } = await V.adrestenEkle({ ad: "Uzaktan", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE);
    expect(kayit.durum).toBe("yukleniyor");
    const v = await bitis;
    expect(v).toMatchObject({ durum: "hazir", boyut: veri.byteLength, sureSn: 30 });
    expect(dunya.depo.get(v.dosyaYolu!)!.veri.equals(veri)).toBe(true);
  });

  it("Google Drive ve Dropbox bağlantılarını indirme adresine çevirir", () => {
    expect(V.indirmeAdresi("https://drive.google.com/file/d/1AbC-_9/view?usp=sharing")).toBe("https://drive.usercontent.google.com/download?id=1AbC-_9&export=download&confirm=t");
    expect(V.indirmeAdresi("https://www.dropbox.com/scl/fi/x/v.mp4?rlkey=a&dl=0")).toBe("https://www.dropbox.com/scl/fi/x/v.mp4?rlkey=a&dl=1");
    expect(V.indirmeAdresi("https://ornek.com/a.mp4")).toBe("https://ornek.com/a.mp4");
  });

  it("web sayfasını, büyük dosyayı ve kapalı bağlantıyı açıklayarak reddeder", async () => {
    const ekle = async () => (await V.adrestenEkle({ ad: "x", adres: "https://ornek.com/v", kaynak: "claude" }, CLAUDE)).bitis;
    sunulan = () => ({ tur: "text/html; charset=utf-8", govde: Buffer.from("<html>") });
    await expect(ekle()).rejects.toThrow(/web sayfası/);
    sunulan = () => ({ durum: 403 });
    await expect(ekle()).rejects.toThrow(/HTTP 403/);
    sunulan = () => ({ tur: "video/mp4", boy: EN_BUYUK_VIDEO + 1, govde: Buffer.from("x"), kes: 1 });
    await expect(ekle()).rejects.toThrow(/en fazla/);
    const db = await veritabani();
    expect(await db.select().from(sema.videolar)).toEqual([]);
  });

  it("indirme yarıda koparsa yarım video bırakmaz", async () => {
    sunulan = () => ({ tur: "video/mp4", govde: sahteMp4({ boyut: 9_000_000 }), kes: 4_000_000 });
    const { bitis } = await V.adrestenEkle({ ad: "Yarım", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE);
    await expect(bitis).rejects.toThrow(/koptu/);
    const db = await veritabani();
    expect((await db.select().from(sema.videolar)).map((v) => [v.durum, v.dosyaUrl])).toEqual([["hata", null]]);
    expect(dunya.depo.size).toBe(0);
  });

  it("çok yavaş sunucuyu bekleyip durmaz, nedenini kayda yazar", async () => {
    sunulan = () => ({ tur: "video/mp4", govde: sahteMp4(), beklet: true });
    const { kayit, bitis } = await V.adrestenEkle({ ad: "Yavaş", adres: "https://ornek.com/v.mp4", kaynak: "claude" }, CLAUDE, 300);
    await expect(bitis).rejects.toThrow(/çok yavaş/);
    expect(await V.videoGetir(kayit.id)).toMatchObject({ durum: "hata", boyut: null });
  });
});

describe("düzenleme, silme ve temizlik", () => {
  it("kapağı değiştirir, eskisini siler", async () => {
    const v = await videoKoy(dunya);
    const ilk = await V.kapakYaz(v.id, Buffer.from("jpg1"), "image/jpeg", { secildi: false });
    const son = await V.kapakYaz(v.id, Buffer.from("jpg22"), "image/jpeg", { secildi: true });
    expect([ilk.kapakSecildi, son.kapakSecildi]).toEqual([false, true]);
    expect([ilk.kapakBoyut, son.kapakBoyut]).toEqual([4, 5]);
    expect(son.kapakUrl).not.toBe(ilk.kapakUrl);
    expect(dunya.depo.has(ilk.kapakYolu!)).toBe(false);
    expect(dunya.depo.has(son.kapakYolu!)).toBe(true);
    await expect(V.kapakYaz(v.id, Buffer.from("x"), "image/svg+xml", { secildi: true })).rejects.toThrow(/JPG/);
  });

  it("her kapağı bütün platformların kabul ettiği JPG'ye çevirir", async () => {
    const v = await videoKoy(dunya);
    const gurultu = async (kenar: number) => sharp(randomBytes(kenar * kenar * 3), { raw: { width: kenar, height: kenar, channels: 3 } });
    const kaydedilen = async (veri: Buffer, tur: string) => {
      const y = await V.kapakYaz(v.id, veri, tur, { secildi: true });
      const dosya = dunya.depo.get(y.kapakYolu!)!;
      expect([dosya.tur, y.kapakYolu!.endsWith(".jpg"), y.kapakBoyut]).toEqual(["image/jpeg", true, dosya.veri.byteLength]);
      return { boyut: dosya.veri.byteLength, ...(await sharp(dosya.veri).metadata()) };
    };
    const saydam = await sharp({ create: { width: 60, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toBuffer();
    expect(await kaydedilen(saydam, "image/png")).toMatchObject({ format: "jpeg", width: 60, height: 40 });
    expect(await kaydedilen(await (await gurultu(300)).webp().toBuffer(), "image/webp")).toMatchObject({ format: "jpeg", width: 300 });
    const dev = await (await gurultu(2400)).jpeg({ quality: 95 }).toBuffer();
    expect(dev.byteLength).toBeGreaterThan(4_000_000);
    const kucuk = await kaydedilen(dev, "image/jpeg");
    expect(kucuk.width).toBe(1920);
    expect(kucuk.boyut).toBeLessThan(2_000_000);
    await expect(V.kapakYaz(v.id, Buffer.from("resim degil"), "image/png", { secildi: true })).rejects.toThrow(/açılamadı/);
  });

  it("arama büyük küçük Türkçe harf ayırmaz", async () => {
    await videoKoy(dunya, { ad: "IŞIK Hızı ve Zaman" });
    await videoKoy(dunya, { ad: "İstanbul'un Çöküşü" });
    const ara = async (s: string) => (await V.videolariGetir({ ara: s })).videolar.map((v) => v.ad);
    for (const s of ["ışık", "IŞIK", "Işık hızı", "isik".replace("s", "ş")]) expect(await ara(s), s).toEqual(["IŞIK Hızı ve Zaman"]);
    for (const s of ["istanbul", "İSTANBUL", "ÇÖKÜŞÜ", "çöküşü"]) expect(await ara(s), s).toEqual(["İstanbul'un Çöküşü"]);
  });

  it("arama özel karakterlerle şaşmaz", async () => {
    await videoKoy(dunya, { ad: "%100 gerçek" });
    await videoKoy(dunya, { ad: "Başka" });
    expect((await V.videolariGetir({ ara: "%" })).videolar.map((v) => v.ad)).toEqual(["%100 gerçek"]);
    expect((await V.videolariGetir({})).toplam).toBe(2);
    expect((await V.depoKullanimi()).adet).toBe(2);
  });

  async function paylasilmis(durum: "yayinda" | "bekliyor", gunOnce: number) {
    const h = (await (await veritabani()).select().from(sema.hesaplar).limit(1))[0] ?? (await hesapKoy("youtube"));
    const v = await videoKoy(dunya, { kapak: true });
    const db = await veritabani();
    const an = new Date(Date.now() - gunOnce * 86_400_000);
    await db.update(sema.videolar).set({ olusturuldu: an }).where(eq(sema.videolar.id, v.id));
    await db.insert(sema.paylasimlar).values({ id: `pay_${v.id}`, videoId: v.id, durum: "onaylandi", olusturan: "claude", ad: "x" });
    await db.insert(sema.hedefler).values({ id: `hdf_${v.id}`, paylasimId: `pay_${v.id}`, hesapId: h.id, platform: h.platform, durum, bitti: durum === "yayinda" ? an : null });
    return v;
  }

  it("yalnızca her yere çıkmış eski videonun dosyasını temizler, kapağı ve kaydı tutar", async () => {
    const eski = await paylasilmis("yayinda", 10);
    const yeni = await paylasilmis("yayinda", 2);
    const bekleyen = await paylasilmis("bekliyor", 10);
    const hicPaylasilmayan = await videoKoy(dunya);
    expect(await V.yayinlananlariTemizle(7)).toBe(1);
    expect(await V.videoGetir(eski.id)).toMatchObject({ durum: "temizlendi", dosyaUrl: null, kapakUrl: eski.kapakUrl });
    expect(dunya.depo.has(eski.dosyaYolu!)).toBe(false);
    for (const v of [yeni, bekleyen, hicPaylasilmayan]) expect(dunya.depo.has(v.dosyaYolu!)).toBe(true);
  });

  it("bekleyen paylaşımı olan video silinmez, geçmişi olanın yalnızca dosyası silinir", async () => {
    const bekleyen = await paylasilmis("bekliyor", 1);
    await expect(V.videoSil(bekleyen.id, CLAUDE)).rejects.toThrow(/bitmemiş paylaşımı var: ".+"\. Önce onu iptal et/);
    expect(dunya.depo.has(bekleyen.dosyaYolu!)).toBe(true);
    const gecmisli = await paylasilmis("yayinda", 1);
    await V.videoSil(gecmisli.id, CLAUDE);
    expect((await V.videoGetir(gecmisli.id))!.durum).toBe("temizlendi");
    const bos = await videoKoy(dunya);
    await V.videoSil(bos.id, CLAUDE);
    expect(await V.videoGetir(bos.id)).toBeNull();
    expect(dunya.depo.has(bos.dosyaYolu!)).toBe(false);
  });
});
