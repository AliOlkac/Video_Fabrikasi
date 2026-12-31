import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
const { yuklemeAdresi, EN_BUYUK_VIDEO } = await import("@/lib/depo");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let sunulan: (yol: string, baslik: Record<string, unknown>) => { durum?: number; tur?: string; govde?: Buffer; boy?: number; kes?: number };
const CLAUDE = { kim: "claude" as const };

beforeAll(async () => {
  kapat = await yeniVeritabani();
  dunya = await dunyaKur();
  disari = createServer((req, res) => {
    const s = sunulan(req.url!, req.headers);
    const govde = s.govde ?? Buffer.from("");
    res.writeHead(s.durum ?? 200, { ...(s.tur ? { "content-type": s.tur } : {}), "content-length": s.boy ?? govde.byteLength });
    if (s.kes) {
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
});

describe("düzenleme, silme ve temizlik", () => {
  it("kapağı değiştirir, eskisini siler", async () => {
    const v = await videoKoy(dunya);
    const ilk = await V.kapakYaz(v.id, Buffer.from("jpg1"), "image/jpeg");
    const son = await V.kapakYaz(v.id, Buffer.from("jpg2"), "image/jpeg");
    expect(son.kapakUrl).not.toBe(ilk.kapakUrl);
    expect(dunya.depo.has(ilk.kapakYolu!)).toBe(false);
    expect(dunya.depo.has(son.kapakYolu!)).toBe(true);
    await expect(V.kapakYaz(v.id, Buffer.from("x"), "image/svg+xml")).rejects.toThrow(/JPG/);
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
