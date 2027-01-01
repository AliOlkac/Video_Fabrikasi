import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka } from "@/lib/db/sema";
import { markaEkle, markaGuncelle } from "@/lib/markalar";
import { onayKuraliniDegistir } from "@/lib/onay-kurali";
import type { Platform } from "@/lib/platformlar/tipler";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, markaVeHesaplar, videoKoy, yeniVeritabani } from "./sahte/kurulum";

const baslat = vi.hoisted(() => vi.fn(async (_p: { id: string; surum: number; zaman: Date | null }, _k?: string) => true));
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: baslat }));

const P = await import("@/lib/paylasimlar");
const { supur } = await import("@/lib/yayin/supur");

let dunya: SahteDunya;
let kapat: () => Promise<void>;
let marka: Marka;
let hesap: Record<Platform, Hesap>;
const CLAUDE = { kim: "claude" as const };
const BEN = { kim: "yonetici" as const };
const SAAT = 3_600_000;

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
  await db.delete(sema.paylasimlar);
  await db.delete(sema.hesaplar);
  await db.delete(sema.markalar);
  await db.delete(sema.sayaclar);
  ({ marka, hesap } = await markaVeHesaplar());
  baslat.mockClear();
});

const yt = (ek = {}) => ({ hesapId: hesap.youtube.id, baslik: "Başlık", aciklama: "Açıklama", ...ek });
const fb = (ek = {}) => ({ hesapId: hesap.facebook.id, aciklama: "Metin", ...ek });
async function hazirla(s: Partial<Parameters<typeof P.paylasimOlustur>[0]> = {}, kim: Parameters<typeof P.paylasimOlustur>[1] = CLAUDE) {
  const video = s.videoId ? { id: s.videoId } : await videoKoy(dunya);
  return (await P.paylasimOlustur({ videoId: video.id, hedefler: [yt()], ...s }, kim)).paylasim;
}

describe("onay", () => {
  it("Claude'un hazırladığı paylaşım onay bekler ve hiçbir şey başlamaz", async () => {
    const p = await hazirla({ claudeNotu: "Hedefim ilk 3 saniye" });
    expect(p).toMatchObject({ durum: "onay_bekliyor", olusturan: "claude", claudeNotu: "Hedefim ilk 3 saniye", surum: 1, genel: "onay_bekliyor" });
    expect(baslat).not.toHaveBeenCalled();
  });

  it("paylaşımın adı: verilen ad, yoksa ilk başlık, o da yoksa videonun adı", async () => {
    const video = await videoKoy(dunya);
    const ad = async (s: Parameters<typeof hazirla>[0]) => (await hazirla({ videoId: video.id, tekrarIzni: true, ...s })).ad;
    expect(await ad({ ad: " Aslan ", hedefler: [yt()] })).toBe("Aslan");
    expect(await ad({ ad: " ", hedefler: [fb(), yt({ baslik: " Küçük aslan " })] })).toBe("Küçük aslan");
    expect(await ad({ hedefler: [fb()] })).toBe(video.ad);
  });

  it("yönetici yalnızca gördüğü sürümü onaylayabilir", async () => {
    const p = await hazirla();
    const { paylasim: yeni } = await P.paylasimGuncelle(p.id, 1, { hedefler: [yt({ baslik: "Gizlice değişti" })] }, CLAUDE);
    await expect(P.paylasimOnayla(p.id, 1)).rejects.toThrow(/değişti/);
    expect((await P.paylasimGetir(p.id))!.durum).toBe("onay_bekliyor");
    const o = await P.paylasimOnayla(p.id, yeni.surum);
    expect(o).toMatchObject({ durum: "onaylandi", onaylayan: "yonetici", genel: "sirada" });
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(baslat.mock.calls[0]![0]).toMatchObject({ id: p.id, surum: o.surum });
  });

  it("onaydan sonra Claude değiştirirse onay düşer, yönetici değiştirirse düşmez", async () => {
    const p = await hazirla({ zaman: new Date(Date.now() + SAAT) });
    const o = await P.paylasimOnayla(p.id, p.surum);
    const b = await P.paylasimGuncelle(p.id, o.surum, { hedefler: [yt({ baslik: "Benim başlığım" })] }, BEN);
    expect(b.paylasim).toMatchObject({ durum: "onaylandi", onaylayan: "yonetici" });
    expect(baslat.mock.calls.at(-1)![0]).toMatchObject({ surum: b.paylasim.surum });
    const c = await P.paylasimGuncelle(p.id, b.paylasim.surum, { zaman: new Date(Date.now() + 2 * SAAT) }, CLAUDE);
    expect(c.paylasim).toMatchObject({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null });
  });

  it("marka kuralı kapalıysa onaysız çıkar; başka markanın hesabı katılırsa yine onay ister", async () => {
    await onayKuraliniDegistir(marka.id, false);
    const p = await hazirla({ hemen: true });
    expect(p).toMatchObject({ durum: "onaylandi", onaylayan: "marka_kurali" });
    expect(baslat).toHaveBeenCalledTimes(1);
    const digeri = await markaEkle({ ad: "Diğer" });
    const baska = await hesapKoy("facebook", { hariciKimlik: "900200", markaId: digeri.id });
    expect((await hazirla({ hedefler: [yt(), { hesapId: baska.id, aciklama: "x" }] })).durum).toBe("onay_bekliyor");
    const markasiz = await hesapKoy("facebook", { hariciKimlik: "900300", markaId: null });
    expect((await hazirla({ hedefler: [{ hesapId: markasiz.id, aciklama: "x" }] })).durum).toBe("onay_bekliyor");
  });

  it("geri gönderilen paylaşım, marka kuralı kapalı olsa bile yöneticiye geri gelir", async () => {
    const p = await hazirla();
    const g = await P.paylasimGeriGonder(p.id, p.surum, "Başlık daha kısa olsun");
    expect(g).toMatchObject({ durum: "duzeltme", yoneticiNotu: "Başlık daha kısa olsun" });
    await onayKuraliniDegistir(marka.id, false);
    const { paylasim } = await P.paylasimGuncelle(p.id, g.surum, { hedefler: [yt({ baslik: "Kısa" })] }, CLAUDE);
    expect(paylasim).toMatchObject({ durum: "onay_bekliyor", yoneticiNotu: null });
    expect(baslat).not.toHaveBeenCalled();
  });

  it("saati geçen paylaşım onaylanınca kendiliğinden çıkmaz; 'şimdi' ya da yeni saat ister", async () => {
    const p = await hazirla({ zaman: new Date(Date.now() + SAAT) });
    const db = await veritabani();
    await db
      .update(sema.paylasimlar)
      .set({ zaman: new Date(Date.now() - 2 * SAAT) })
      .where(eq(sema.paylasimlar.id, p.id));
    await expect(P.paylasimOnayla(p.id, p.surum)).rejects.toThrow(/saat geçmiş/);
    const o = await P.paylasimOnayla(p.id, p.surum, { simdi: true });
    expect(Math.abs(o.zaman!.getTime() - Date.now())).toBeLessThan(5000);
  });

  it("aynı anda gelen iki onaydan biri geçer", async () => {
    const p = await hazirla();
    const s = await Promise.allSettled([P.paylasimOnayla(p.id, p.surum), P.paylasimOnayla(p.id, p.surum)]);
    expect(s.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(baslat).toHaveBeenCalledTimes(1);
  });
});

describe("denetim", () => {
  it("bütün sorunları tek seferde söyler", async () => {
    const video = await videoKoy(dunya, { sureSn: 1000 });
    const hata = await P.paylasimOlustur(
      { videoId: video.id, hedefler: [yt({ baslik: "" }), { hesapId: hesap.instagram.id, etiketler: ["a", "b", "c", "d", "e", "f"] }, { hesapId: hesap.tiktok.id, aciklama: "x" }] },
      CLAUDE,
    ).catch((h: unknown) => h);
    expect(hata).toMatchObject({ name: "IsKurali" });
    const metin = (hata as { ayrintilar: string[] }).ayrintilar.join("\n");
    expect(metin).toMatch(/YouTube.*başlık gerekli/);
    expect(metin).toMatch(/Instagram.*En fazla 5/);
    expect(metin).toMatch(/Instagram.*15 dakika/);
    expect(metin).toMatch(/TikTok.*10 dakika/);
  });

  it("aynı videonun aynı hesaba ikinci kez gitmesini engeller, bilerek istenirse izin verir", async () => {
    const video = await videoKoy(dunya);
    await hazirla({ videoId: video.id });
    await expect(hazirla({ videoId: video.id })).rejects.toThrow(/zaten var/);
    expect((await P.paylasimOlustur({ videoId: video.id, hedefler: [yt()], tekrarIzni: true }, CLAUDE)).uyarilar.join()).toMatch(/zaten var/);
    expect((await hazirla({ videoId: video.id, hedefler: [fb()] })).durum).toBe("onay_bekliyor");
  });

  it("aynı anda gelen iki istek aynı paylaşımı iki kez açamaz", async () => {
    const video = await videoKoy(dunya);
    const sonuclar = await Promise.allSettled(Array.from({ length: 6 }, () => P.paylasimOlustur({ videoId: video.id, hedefler: [yt()] }, CLAUDE)));
    expect(sonuclar.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    for (const s of sonuclar) if (s.status === "rejected") expect(String(s.reason)).toMatch(/zaten var/);
    expect(await (await veritabani()).select().from(sema.paylasimlar)).toHaveLength(1);

    // Ayrı ayrı açılmış iki paylaşıma aynı hesabı aynı anda eklemek de aynı kurala uyar.
    const a = await hazirla({ videoId: (await videoKoy(dunya)).id, hedefler: [fb()] });
    const b = await hazirla({ videoId: (await videoKoy(dunya)).id, hedefler: [fb()] });
    const ortak = await videoKoy(dunya);
    const tasi = (p: { id: string; surum: number }) => P.paylasimGuncelle(p.id, p.surum, { videoId: ortak.id }, CLAUDE);
    const tasima = await Promise.allSettled([tasi(a), tasi(b)]);
    expect(tasima.filter((s) => s.status === "fulfilled")).toHaveLength(1);
  });

  it("aynı saate düşen iki paylaşımı uyarır ama engellemez", async () => {
    const zaman = new Date(Date.now() + 5 * SAAT);
    await hazirla({ zaman });
    const video = await videoKoy(dunya);
    const { uyarilar } = await P.paylasimOlustur({ videoId: video.id, zaman: new Date(zaman.getTime() + 10 * 60_000), hedefler: [yt()] }, CLAUDE);
    expect(uyarilar.join()).toMatch(/aynı saatlerde/);
  });

  it("kopmuş, kapalı ya da olmayan hesabı ve geçmiş saati kabul etmez", async () => {
    const db = await veritabani();
    await db.update(sema.hesaplar).set({ durum: "yeniden_bagla" }).where(eq(sema.hesaplar.id, hesap.youtube.id));
    await expect(hazirla()).rejects.toThrow(/yeniden bağla/);
    await expect(hazirla({ hedefler: [{ hesapId: "hes_yok" }] })).rejects.toThrow(/yok/);
    await expect(hazirla({ hedefler: [fb()], zaman: new Date(Date.now() - SAAT) })).rejects.toThrow(/geçmişte/);
    await expect(hazirla({ hedefler: [fb(), fb()] })).rejects.toThrow(/iki kez/);
    await expect(hazirla({ hedefler: [] })).rejects.toThrow(/En az bir hesap/);
  });

  it("marka varsayılanlarını uygular, ilgisiz ayarları atar", async () => {
    await markaGuncelle(marka.id, { varsayilan: { youtube: { gizlilik: "unlisted", kategori: "27", cocukIcin: true }, facebook: {} } });
    const p = await hazirla({ hedefler: [yt({ ayarlar: { kategori: "24", duet: false } }), fb({ ayarlar: { gizlilik: "public" } })] });
    expect(p.hedefler[0]!.ayarlar).toEqual({ gizlilik: "unlisted", kategori: "24", cocukIcin: true, dil: "tr" });
    expect(p.hedefler[1]!.ayarlar).toEqual({});
  });
});

describe("değişiklik ve iptal", () => {
  it("hesap ekler, çıkarır; dokunulmayanı olduğu gibi bırakır", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const { paylasim } = await P.paylasimGuncelle(p.id, 1, { cikar: [hesap.youtube.id], hedefler: [{ hesapId: hesap.instagram.id, aciklama: "IG" }] }, CLAUDE);
    expect(paylasim.hedefler.map((h) => [h.platform, h.aciklama])).toEqual([
      ["instagram", "IG"],
      ["facebook", "Metin"],
    ]);
    expect(paylasim.surum).toBe(2);
    await expect(P.paylasimGuncelle(p.id, 2, { cikar: [hesap.instagram.id, hesap.facebook.id] }, CLAUDE)).rejects.toThrow(/En az bir hesap/);
  });

  it("yarısı yayınlanmış paylaşımda yalnızca kalan hesap değişir", async () => {
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const o = await P.paylasimOnayla(p.id, p.surum);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "yayinda", bitti: new Date(), hariciKimlik: "x" }).where(eq(sema.hedefler.id, o.hedefler[0]!.id));
    await expect(P.paylasimGuncelle(p.id, o.surum, { hedefler: [yt({ baslik: "Olmaz" })] }, BEN)).rejects.toThrow(/Yayınlanmış/);
    const { paylasim } = await P.paylasimGuncelle(p.id, o.surum, { hedefler: [fb({ aciklama: "Yeni" })] }, BEN);
    expect(paylasim.hedefler.map((h) => h.durum)).toEqual(["yayinda", "bekliyor"]);
    const i = await P.paylasimIptal(p.id, BEN);
    expect(i.durum).toBe("onaylandi");
    expect(i.hedefler.map((h) => h.durum)).toEqual(["yayinda", "iptal"]);
    expect(i.genel).toBe("yayinda");
    await expect(P.paylasimIptal(p.id, BEN)).rejects.toThrow(/yayınlanmış/);
  });

  it("yüklenmekte olan paylaşım değiştirilemez, iptal edilemez", async () => {
    const p = await hazirla();
    const o = await P.paylasimOnayla(p.id, p.surum);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "yayinlaniyor" }).where(eq(sema.hedefler.paylasimId, p.id));
    await expect(P.paylasimGuncelle(p.id, o.surum, { ad: "x" }, BEN)).rejects.toThrow(/yayınlanıyor/);
    await expect(P.paylasimIptal(p.id, BEN)).rejects.toThrow(/durdurulamaz/);
    await expect(P.paylasimGeriGonder(p.id, o.surum, "dur")).rejects.toThrow(/yayınlanıyor/);
  });

  it("görünümler doğru kayıtları getirir", async () => {
    const taslak = await hazirla({ taslak: true });
    const bekleyen = await hazirla();
    const planli = await P.paylasimOnayla((await hazirla({ zaman: new Date(Date.now() + SAAT) })).id, 1);
    const elle = await P.paylasimOnayla((await hazirla()).id, 1);
    const biten = await P.paylasimOnayla((await hazirla()).id, 1);
    const db = await veritabani();
    await db.update(sema.hedefler).set({ durum: "elle_bekliyor" }).where(eq(sema.hedefler.paylasimId, elle.id));
    await db.update(sema.hedefler).set({ durum: "yayinda" }).where(eq(sema.hedefler.paylasimId, biten.id));
    const g = async (gorunum: (typeof P.GORUNUMLER)[number]) => (await P.paylasimlariGetir({ gorunum })).map((p) => p.id);
    expect(await g("bekleyen")).toEqual([bekleyen.id, taslak.id]);
    expect(await g("planli")).toEqual([planli.id]);
    expect(await g("senden_beklenen")).toEqual([elle.id]);
    expect((await g("gecmis")).sort()).toEqual([elle.id, biten.id].sort());
    expect(await g("hepsi")).toHaveLength(5);
    expect((await P.paylasimlariGetir({ hesapId: hesap.facebook.id })).length).toBe(0);
  });
});

describe("kontrol turu", () => {
  it("saatinde çıkamayan paylaşımı habersiz yayınlamaz, onaya düşürür", async () => {
    const p = await P.paylasimOnayla((await hazirla({ zaman: new Date(Date.now() + SAAT) })).id, 1);
    const db = await veritabani();
    await db
      .update(sema.paylasimlar)
      .set({ zaman: new Date(Date.now() - 7 * SAAT) })
      .where(eq(sema.paylasimlar.id, p.id));
    baslat.mockClear();
    expect(await supur()).toBe(true);
    expect(await P.paylasimGetir(p.id)).toMatchObject({ durum: "onay_bekliyor", surum: p.surum + 1 });
    expect(baslat).not.toHaveBeenCalled();
    expect(await supur()).toBe(false);
  });

  it("zamanlayıcısı kurulmamış olanı kurar, uzak tarihliyi bekletir", async () => {
    const yakin = await P.paylasimOnayla((await hazirla({ zaman: new Date(Date.now() + 20 * SAAT) })).id, 1);
    await P.paylasimOnayla((await hazirla({ zaman: new Date(Date.now() + 90 * SAAT) })).id, 1);
    const kurulu = await P.paylasimOnayla((await hazirla({ zaman: new Date(Date.now() + 10 * SAAT) })).id, 1);
    const db = await veritabani();
    await db.update(sema.paylasimlar).set({ kurulanSurum: kurulu.surum }).where(eq(sema.paylasimlar.id, kurulu.id));
    baslat.mockClear();
    await supur();
    expect(baslat.mock.calls.map((c) => c[0].id)).toEqual([yakin.id]);
  });

  it("on dakikadır kimsenin bakmadığı yayını yeniden canlandırır", async () => {
    const p = await P.paylasimOnayla((await hazirla()).id, 1);
    const db = await veritabani();
    const once = new Date(Date.now() - 40 * 60_000);
    await db.update(sema.paylasimlar).set({ onaylandi: once, kurulanSurum: p.surum }).where(eq(sema.paylasimlar.id, p.id));
    await db
      .update(sema.hedefler)
      .set({ durum: "yayinlaniyor", basladi: once, kilit: "olu", kilitBitis: new Date(Date.now() - 20 * 60_000) })
      .where(eq(sema.hedefler.paylasimId, p.id));
    baslat.mockClear();
    await supur();
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(baslat.mock.calls[0]![1]).toMatch(/^k\d+$/);
    // Kilidi canlı olana dokunulmaz.
    await db
      .update(sema.hedefler)
      .set({ kilitBitis: new Date(Date.now() + 60_000) })
      .where(eq(sema.hedefler.paylasimId, p.id));
    await db.delete(sema.sayaclar);
    baslat.mockClear();
    await supur();
    expect(baslat).not.toHaveBeenCalled();
  });
});

describe("yarısı yayınlanmış paylaşım", () => {
  const koy = async (id: string, a: Partial<typeof sema.hedefler.$inferInsert>) => void (await (await veritabani()).update(sema.hedefler).set(a).where(eq(sema.hedefler.id, id)));
  /** YouTube çıktı, Facebook hata aldı, Claude düzeltti: paylaşım onay bekliyor. */
  async function yarim() {
    const o = await P.paylasimOnayla((await hazirla({ hedefler: [yt(), fb()] })).id, 1);
    const [a, b] = ["youtube", "facebook"].map((x) => o.hedefler.find((h) => h.platform === x)!) as [(typeof o.hedefler)[0], (typeof o.hedefler)[0]];
    await koy(a.id, { durum: "yayinda", bitti: new Date() });
    await koy(b.id, { durum: "hata", hata: "Olmadı" });
    const p = (await P.paylasimGuncelle(o.id, o.surum, { hedefler: [fb({ aciklama: "Yeni" })] }, CLAUDE)).paylasim;
    expect(p.durum).toBe("onay_bekliyor");
    return { p, b };
  }
  const gorunum = async (g: "bekleyen" | "gecmis") => (await P.paylasimlariGetir({ gorunum: g })).length;

  it.each(["iptal", "vazgeç", "çıkar"])("kalan hesap durdurulunca (%s) karar bekleyenlerden çıkar, geçmişe iner", async (yol) => {
    const { p, b } = await yarim();
    const s =
      yol === "iptal"
        ? await P.paylasimIptal(p.id, BEN, p.surum)
        : yol === "vazgeç"
          ? await P.hedeftenVazgec(b.id)
          : (await P.paylasimGuncelle(p.id, p.surum, { cikar: [hesap.facebook.id] }, CLAUDE)).paylasim;
    expect(s).toMatchObject({ durum: "onaylandi", genel: "yayinda" });
    expect([await gorunum("bekleyen"), await gorunum("gecmis")]).toEqual([0, 1]);
  });

  it("onay beklerken bütün hesaplardan vazgeçilirse iptal olur", async () => {
    const p = await hazirla();
    expect((await P.hedeftenVazgec(p.hedefler[0]!.id)).durum).toBe("iptal");
    expect(await gorunum("bekleyen")).toBe(0);
  });
});

describe("listeleme", () => {
  it("aynı saate planlananlar sayfalar arasında kaybolmaz, iki kez gelmez", async () => {
    const video = await videoKoy(dunya);
    const db = await veritabani();
    const zaman = new Date(Date.now() + 24 * SAAT);
    await db
      .insert(sema.paylasimlar)
      .values(Array.from({ length: 70 }, (_, i) => ({ id: `pay_s${i}`, videoId: video.id, ad: `${i}`, zaman, durum: "onaylandi" as const, olusturan: "claude" as const })));
    const g: string[] = [];
    for (let atla = 0; atla < 70; atla += 25) g.push(...(await P.paylasimlariGetir({ sinir: 25, atla })).map((p) => p.id));
    expect([g.length, new Set(g).size]).toEqual([70, 70]);
  });

  it("marka süzgeci hesabın bugünkü markasına bakar", async () => {
    const diger = await markaEkle({ ad: "Diğer" });
    const p = await hazirla({ hedefler: [yt(), fb()] });
    const db = await veritabani();
    await db.update(sema.hesaplar).set({ markaId: diger.id }).where(eq(sema.hesaplar.id, hesap.facebook.id));
    const tek = await hazirla();
    const idler = async (m: string) => (await P.paylasimlariGetir({ markaId: m })).map((x) => x.id).sort();
    expect(await idler(marka.id)).toEqual([p.id, tek.id].sort());
    expect(await idler(diger.id)).toEqual([p.id]);
    expect((await P.paylasimGetir(p.id))!.marka!.id).toBe(marka.id);

    // Bütün hesapları taşındıysa gösterilen marka da değişir; hesapları markasızsa kayıttaki marka geçerlidir.
    await db.update(sema.hesaplar).set({ markaId: diger.id });
    expect((await P.paylasimGetir(p.id))!.marka!.id).toBe(diger.id);
    await db.update(sema.hesaplar).set({ markaId: null });
    expect(await idler(marka.id)).toEqual([p.id, tek.id].sort());
    expect((await P.paylasimGetir(p.id))!.marka!.id).toBe(marka.id);
  });
});
