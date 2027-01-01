import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka } from "@/lib/db/sema";
import { markaEkle } from "@/lib/markalar";
import { hesabiMarkayaBagla, markaSil, onayaDonen, onayKuraliniDegistir } from "@/lib/onay-kurali";
import { paylasimOlaylari } from "@/lib/olay";
import type { Platform } from "@/lib/platformlar/tipler";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, markaVeHesaplar, videoKoy, yeniVeritabani } from "./sahte/kurulum";

/**
 * Onay istemeyen markada bile yöneticinin sözü geçer: kuralı geri açınca sıradakiler
 * onaya döner, "olmaz" dediği video Claude eliyle habersiz çıkmaz.
 */
const baslat = vi.hoisted(() => vi.fn(async (_p: { id: string; surum: number; zaman: Date | null }, _k?: string) => true));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: baslat }));

const P = await import("@/lib/paylasimlar");

const CLAUDE = { kim: "claude" as const };
const BEN = { kim: "yonetici" as const };
const SAAT = 3_600_000;
const yarin = () => new Date(Date.now() + 24 * SAAT);

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let marka: Marka;
let hesap: Record<Platform, Hesap>;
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
  await db.delete(sema.olaylar);
  await db.delete(sema.paylasimlar);
  await db.delete(sema.hesaplar);
  await db.delete(sema.markalar);
  ({ marka, hesap } = await markaVeHesaplar());
  await onayKuraliniDegistir(marka.id, false);
  baslat.mockClear();
});

const yt = (ek = {}) => ({ hesapId: hesap.youtube.id, baslik: "Başlık", aciklama: "Açıklama", ...ek });
const fb = (ek = {}) => ({ hesapId: hesap.facebook.id, aciklama: "Metin", ...ek });
async function hazirla(s: Partial<Parameters<typeof P.paylasimOlustur>[0]> = {}, kim: Parameters<typeof P.paylasimOlustur>[1] = CLAUDE) {
  const videoId = s.videoId ?? (await videoKoy(dunya)).id;
  return (await P.paylasimOlustur({ zaman: yarin(), hedefler: [yt()], ...s, videoId }, kim)).paylasim;
}
const oku = async (id: string) => (await P.paylasimGetir(id))!;

describe("kural değişince", () => {
  it("onay yeniden istenirse sırada bekleyenler onaya döner; senin onayladıkların yerinde kalır", async () => {
    const kuralla = await hazirla();
    expect(kuralla).toMatchObject({ durum: "onaylandi", onaylayan: "marka_kurali" });
    const taslak = await hazirla({ taslak: true });
    const senin = await P.paylasimOnayla(taslak.id, taslak.surum);
    expect(await onayKuraliniDegistir(marka.id, true)).toBe(1);
    expect(await oku(kuralla.id)).toMatchObject({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, surum: kuralla.surum + 1 });
    expect(await oku(senin.id)).toMatchObject({ durum: "onaylandi", surum: senin.surum });
    expect((await paylasimOlaylari(kuralla.id)).at(-1)).toMatchObject({ kim: "sistem", tur: "onaya_dondu" });
    // Kuralı yeniden kapatmak, önüne gelmiş paylaşımı kendiliğinden geçirmez.
    expect(await onayKuraliniDegistir(marka.id, false)).toBe(0);
    expect((await oku(kuralla.id)).durum).toBe("onay_bekliyor");
  });

  it("yayını başlamış paylaşıma dokunmaz", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "yayinlaniyor", basladi: new Date() }).where(eq(sema.hedefler.id, p.hedefler[0]!.id));
    expect(await onayKuraliniDegistir(marka.id, true)).toBe(0);
    expect((await oku(p.id)).durum).toBe("onaylandi");
  });

  it("hesap onay isteyen markaya taşınırsa ya da marka silinirse de döner", async () => {
    const siki = await markaEkle({ ad: "Sıkı" });
    const a = await hazirla();
    const b = await hazirla({ hedefler: [fb()] });
    expect(await hesabiMarkayaBagla(hesap.youtube.id, siki.id)).toBe(1);
    expect((await oku(a.id)).durum).toBe("onay_bekliyor");
    expect((await oku(b.id)).durum).toBe("onaylandi");
    expect(await markaSil(marka.id)).toBe(1);
    expect((await oku(b.id)).durum).toBe("onay_bekliyor");
  });

  it("aynı anda Claude düzenliyorsa iki işlem birbirini kilitlemez ve onaysız paylaşım kaçmaz", async () => {
    for (let i = 0; i < 6; i++) {
      await onayKuraliniDegistir(marka.id, false);
      const p = await hazirla();
      const taslak = await hazirla({ taslak: true });
      const sonuc = await Promise.allSettled([
        P.paylasimGuncelle(p.id, p.surum, { hedefler: [yt({ baslik: "Yeni" })] }, CLAUDE),
        P.paylasimGuncelle(taslak.id, taslak.surum, { gonder: true }, CLAUDE),
        onayKuraliniDegistir(marka.id, true),
        hazirla(),
      ]);
      const hatalar = sonuc.filter((x) => x.status === "rejected").map((x) => String(x.reason));
      expect(hatalar.filter((x) => !/değişti/.test(x))).toEqual([]);
      const durumlar = (await P.paylasimlariGetir({})).map((x) => x.durum);
      expect(durumlar.filter((d) => d !== "onay_bekliyor" && d !== "taslak")).toEqual([]);
    }
  });

  it("kaç paylaşımın döndüğü yöneticiye söylenir", () => {
    expect(onayaDonen(0)).toBe("");
    expect(onayaDonen(3)).toBe(" Sırada bekleyen 3 paylaşım da onayına döndü.");
  });
});

describe("yöneticinin önündeki paylaşım", () => {
  it("marka onay istemese de Claude'un düzenlemesiyle yayına geçmez, taslağa da kaçmaz", async () => {
    await onayKuraliniDegistir(marka.id, true);
    const p = await hazirla();
    await onayKuraliniDegistir(marka.id, false);
    const { paylasim } = await P.paylasimGuncelle(p.id, p.surum, { hedefler: [yt({ baslik: "Yeni" })], hemen: true }, CLAUDE);
    expect(paylasim.durum).toBe("onay_bekliyor");
    await expect(P.paylasimGuncelle(p.id, paylasim.surum, { gonder: false }, CLAUDE)).rejects.toThrow(/taslağa geri alınamaz/);
    expect(baslat).not.toHaveBeenCalled();
  });

  it("bir hesaptan vazgeçtiysen Claude o hesabı habersiz geri ekleyemez", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const h = p.hedefler.find((x) => x.platform === "facebook")!;
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "hata", hata: "Olmadı" }).where(eq(sema.hedefler.id, h.id));
    const v = await P.hedeftenVazgec(h.id);
    const { paylasim } = await P.paylasimGuncelle(p.id, v.surum, { hedefler: [fb({ aciklama: "Yine" })] }, CLAUDE);
    expect(paylasim.durum).toBe("onay_bekliyor");
  });

  it("iptal ettiğin videoyu Claude aynı hesaba yeniden hazırlarsa önce sana sorulur", async () => {
    const video = await videoKoy(dunya);
    const p = await hazirla({ videoId: video.id });
    await P.paylasimIptal(p.id, BEN);
    expect((await hazirla({ videoId: video.id })).durum).toBe("onay_bekliyor");
    // Başka hesap ve başka video bundan etkilenmez.
    expect((await hazirla({ videoId: video.id, hedefler: [fb()] })).durum).toBe("onaylandi");
    expect((await hazirla()).durum).toBe("onaylandi");
  });

  it("Claude'un kendi iptali sayılmaz", async () => {
    const video = await videoKoy(dunya);
    const p = await hazirla({ videoId: video.id });
    await P.paylasimIptal(p.id, CLAUDE);
    expect((await hazirla({ videoId: video.id })).durum).toBe("onaylandi");
  });
});

describe("onay istemeyen markada hemen yayın", () => {
  it("Claude saat vermediyse hemen yayınlayacağını açıkça söylemek zorundadır", async () => {
    await expect(hazirla({ zaman: null })).rejects.toThrow(/hemen yayınlanır/);
    expect((await hazirla({ zaman: null, hemen: true })).durum).toBe("onaylandi");
    expect((await hazirla({ zaman: null, taslak: true })).durum).toBe("taslak");
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it("planlı paylaşımın saatini silmek de hemen yayın demektir", async () => {
    const p = await hazirla();
    await expect(P.paylasimGuncelle(p.id, p.surum, { zaman: null }, CLAUDE)).rejects.toThrow(/hemen yayınlanır/);
    expect((await oku(p.id)).zaman).toEqual(p.zaman);
    const { paylasim } = await P.paylasimGuncelle(p.id, p.surum, { zaman: null, hemen: true }, CLAUDE);
    expect(paylasim).toMatchObject({ durum: "onaylandi", zaman: null });
  });

  it("panelden sen hazırladığında sorulmaz", async () => {
    expect((await hazirla({ zaman: null }, BEN)).durum).toBe("onaylandi");
  });
});

describe("düzenleme", () => {
  it("dokunulmayan hesabın izni düşmüşse saat yine değişir; sorun uyarı olarak söylenir, onay beklenir", async () => {
    await onayKuraliniDegistir(marka.id, true);
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const db = await veritabani();
    await db.update(sema.hesaplar).set({ durum: "yeniden_bagla" }).where(eq(sema.hesaplar.id, hesap.facebook.id));
    const zaman = new Date(Date.now() + 48 * SAAT);
    const s = await P.paylasimGuncelle(p.id, p.surum, { zaman }, CLAUDE);
    expect(s.paylasim.zaman).toEqual(zaman);
    expect(s.uyarilar.join()).toMatch(/Facebook.*Yayından önce düzeltilmeli.*izni düşmüş/);
    await expect(P.paylasimGuncelle(p.id, s.paylasim.surum, { hedefler: [fb({ aciklama: "Yeni" })] }, CLAUDE)).rejects.toThrow(/izni düşmüş/);
    await expect(P.paylasimOnayla(p.id, s.paylasim.surum)).rejects.toThrow(/izni düşmüş/);
  });

  it("izin verilmiş tekrarın saati değişirken yeniden izin istenmez; yeni hesap eklenirken istenir", async () => {
    const video = await videoKoy(dunya);
    await hazirla({ videoId: video.id, hedefler: [yt(), fb()] });
    const p = await hazirla({ videoId: video.id, tekrarIzni: true });
    const s = await P.paylasimGuncelle(p.id, p.surum, { zaman: new Date(Date.now() + 48 * SAAT) }, CLAUDE);
    await expect(P.paylasimGuncelle(p.id, s.paylasim.surum, { hedefler: [fb()] }, CLAUDE)).rejects.toThrow(/Facebook.*bekleyen bir paylaşım zaten var.*tekrar_izni/);
  });

  it("paylaşımda olmayan hesabı çıkarmak sessizce geçilmez", async () => {
    const p = await hazirla();
    await expect(P.paylasimGuncelle(p.id, p.surum, { cikar: [hesap.facebook.id] }, CLAUDE)).rejects.toThrow(/bu paylaşımda yok/);
  });
});

describe("onay kartındaki geçmiş", () => {
  it("video aynı hesapta yayınlandıysa ya da sıradaysa söyler", async () => {
    await onayKuraliniDegistir(marka.id, true);
    const video = await videoKoy(dunya);
    const eski = await hazirla({ videoId: video.id, hedefler: [yt(), fb()] });
    const db = await veritabani();
    await db
      .update(sema.hedefler)
      .set({ durum: "yayinda", bitti: new Date("2026-12-30T10:00:00Z") })
      .where(eq(sema.hedefler.id, eski.hedefler.find((h) => h.platform === "youtube")!.id));
    const yeni = await hazirla({ videoId: video.id, hedefler: [yt(), fb()], tekrarIzni: true });
    const tek = await hazirla();
    const s = await P.oncekiYayinlar([yeni, tek], "Europe/Istanbul");
    expect(s.get(yeni.id)).toEqual([
      expect.stringMatching(/^YouTube \(.+\): bu video zaten yayınlandı \(30 Aralık.*13:00\)\.$/),
      expect.stringMatching(/^Facebook \(.+\): bu video için bekleyen bir paylaşım zaten var\.$/),
    ]);
    expect(s.has(tek.id)).toBe(false);
  });
});

/** İki adımda yapılan iş, tek adımda sorulacak soruyu atlatamaz. */
describe("Claude hesabı çıkarıp geri ekleyerek onayı aşamaz", () => {
  const koy = async (id: string, a: Partial<typeof sema.hedefler.$inferInsert>) => void (await (await veritabani()).update(sema.hedefler).set(a).where(eq(sema.hedefler.id, id)));
  const hedef = (p: { hedefler: { id: string; platform: string }[] }, platform: string) => p.hedefler.find((h) => h.platform === platform)!;
  const cikar = () => ({ cikar: [hesap.youtube.id] });
  const guncelle = async (id: string, surum: number, y: Parameters<typeof P.paylasimGuncelle>[2]) => (await P.paylasimGuncelle(id, surum, y, CLAUDE)).paylasim;

  it("saatinde çıkamayıp onaya düşen paylaşımda", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    await koy(hedef(p, "facebook").id, { durum: "yayinda", bitti: new Date() });
    const db = await veritabani();
    const dusur = () =>
      db
        .update(sema.paylasimlar)
        .set({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, zaman: new Date(Date.now() - 8 * SAAT) })
        .where(eq(sema.paylasimlar.id, p.id));
    await dusur();
    baslat.mockClear();
    const c = await guncelle(p.id, p.surum, cikar());
    expect(c.durum).toBe("onaylandi");
    // Önce taslak olarak ekleyip sonra göndermek de bir yol değildir.
    await expect(guncelle(p.id, c.surum, { hedefler: [yt()], gonder: false })).rejects.toThrow(/yöneticinin/i);
    const e = await guncelle(p.id, c.surum, { hedefler: [yt()], hemen: true });
    expect(e.durum).toBe("onay_bekliyor");
    // Kalanı Claude'un kendisi iptal etse de aynı.
    const i = await P.paylasimIptal(p.id, CLAUDE, e.surum);
    expect((await guncelle(p.id, i.surum, { hedefler: [yt()], hemen: true })).durum).toBe("onay_bekliyor");
    expect(baslat).not.toHaveBeenCalled();
  });

  it("yayınlanmış paylaşıma yeni hesap eklemek hemen yayın demektir, açıkça söylenmelidir", async () => {
    const p = await hazirla({ hedefler: [fb()] });
    await koy(p.hedefler[0]!.id, { durum: "yayinda", bitti: new Date() });
    const db = await veritabani();
    await db
      .update(sema.paylasimlar)
      .set({ zaman: new Date(Date.now() - 2 * SAAT) })
      .where(eq(sema.paylasimlar.id, p.id));
    await expect(guncelle(p.id, p.surum, { hedefler: [yt()] })).rejects.toThrow(/hemen: true/);
    expect((await guncelle(p.id, p.surum, { hedefler: [yt()], hemen: true })).durum).toBe("onaylandi");
  });

  it("platformun geri çevirdiği dosyada: taslağa almak, çıkarmak ya da yeni paylaşım açmak işe yaramaz", async () => {
    const geriCevrilmis = async () => {
      const p = await hazirla({ hedefler: [yt(), fb()] });
      await koy(hedef(p, "youtube").id, { durum: "hata", hata: "x", hataKodu: "reddedildi", adim: { ret: true } });
      baslat.mockClear();
      return p;
    };
    let p = await geriCevrilmis();
    const t = await guncelle(p.id, p.surum, { hedefler: [yt({ baslik: "Yeni" })], gonder: false });
    expect(t.durum).toBe("taslak");
    const g = await guncelle(p.id, t.surum, { gonder: true });
    expect(g.durum).toBe("onay_bekliyor");

    p = await geriCevrilmis();
    const c = await guncelle(p.id, p.surum, cikar());
    expect(c.durum).toBe("onaylandi");
    expect((await hazirla({ videoId: p.videoId, hedefler: [yt()] })).durum).toBe("onay_bekliyor");
    expect((await guncelle(p.id, c.surum, { hedefler: [yt()], tekrarIzni: true })).durum).toBe("onay_bekliyor");

    // Yönetici yeniden onaylarsa engel kalkar.
    const o = await P.paylasimOnayla(g.id, g.surum);
    expect(hedef(o, "youtube")).toMatchObject({ durum: "bekliyor", adim: {} });
  });

  it("geri gönderdiğin paylaşımda", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const g = await P.paylasimGeriGonder(p.id, p.surum, "YouTube'a koyma");
    expect((await guncelle(p.id, g.surum, cikar())).durum).toBe("onay_bekliyor");
    expect((await hazirla({ videoId: p.videoId, hedefler: [yt()] })).durum).toBe("onay_bekliyor");
  });
});

describe("onay istemeyen markada sormadan yayın", () => {
  it("saati geçmiş taslak onaya gönderilince hemen çıkmaz; Claude'un bunu açıkça söylemesi gerekir", async () => {
    const t = await hazirla({ taslak: true });
    const db = await veritabani();
    await db
      .update(sema.paylasimlar)
      .set({ zaman: new Date(Date.now() - 2 * SAAT) })
      .where(eq(sema.paylasimlar.id, t.id));
    await expect(P.paylasimGuncelle(t.id, t.surum, { gonder: true }, CLAUDE)).rejects.toThrow(/saat geçmiş.*hemen: true/);
    expect(baslat).not.toHaveBeenCalled();
    expect((await P.paylasimGuncelle(t.id, t.surum, { gonder: true, zaman: yarin() }, CLAUDE)).paylasim.durum).toBe("onaylandi");
  });

  it("platformun geri çevirdiği dosyayı Claude saat değiştirerek yeniden göndermez, metin değiştirirse sana sorulur", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const db = await veritabani();
    const h = p.hedefler.find((x) => x.platform === "youtube")!;
    await db
      .update(sema.hedefler)
      .set({ durum: "hata", hata: "Geri çevrildi", hataKodu: "reddedildi", adim: { ret: true } })
      .where(eq(sema.hedefler.id, h.id));
    const s = await P.paylasimGuncelle(p.id, p.surum, { zaman: new Date(Date.now() + 48 * SAAT) }, CLAUDE);
    expect(s.paylasim.hedefler.find((x) => x.id === h.id)!.durum).toBe("hata");
    expect(s.uyarilar.join()).toMatch(/YouTube.*geri çevirdi/);
    expect((await P.paylasimGuncelle(p.id, s.paylasim.surum, { hedefler: [yt({ baslik: "Yeni" })] }, CLAUDE)).paylasim.durum).toBe("onay_bekliyor");
  });
});
