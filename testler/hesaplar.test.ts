import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import {
  adaylariKaydet,
  baglamayiBaslat,
  baglamayiTamamla,
  elleHesapEkle,
  hesabiKapat,
  hesapJetonu,
  hesaplariGetir,
  metaHesaplariniBul,
  metaJetonuKaydet,
  metaJetonunuTazele,
  secimiOku,
  secimiSil,
} from "@/lib/hesaplar";
import { metaJetonuOku, uygulamaDurumlari, uygulamaGerekli, uygulamaKaydet } from "@/lib/uygulamalar";
import { SAHTE_UYGULAMA, type SahteDunya } from "./sahte/dunya";
import { dunyaKur, hesapKoy, uygulamalariKur, yeniVeritabani } from "./sahte/kurulum";

let dunya: SahteDunya;
let kapat: () => Promise<void>;
beforeAll(async () => {
  kapat = await yeniVeritabani();
});
afterAll(() => kapat());
beforeEach(async () => {
  await dunya?.durdur();
  dunya = await dunyaKur();
  const db = await veritabani();
  await db.delete(sema.hesaplar);
  await db.delete(sema.uygulamalar);
  await db.delete(sema.baglantiIstekleri);
  await uygulamalariKur();
});

const DONUS = "https://panel.example/baglan/youtube/donus";

describe("izin ekranıyla bağlama", () => {
  it("YouTube: gidip döner, hesabı seçtirir, anahtarları şifreli saklar", async () => {
    const adres = new URL(await baglamayiBaslat("youtube", DONUS, null));
    expect(adres.hostname).toBe("accounts.google.com");
    expect(adres.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/youtube");
    expect(adres.searchParams.get("access_type")).toBe("offline");
    const kod = `kod.${adres.searchParams.get("code_challenge")}`;
    const durum = adres.searchParams.get("state")!;
    const secim = await baglamayiTamamla("youtube", durum, kod);
    await expect(baglamayiTamamla("youtube", durum, kod)).rejects.toThrow(/süresi dolmuş/);

    const s = (await secimiOku(secim))!;
    expect(s.adaylar.map((a) => a.ad)).toEqual(["Deneme Kanalı"]);
    const [h] = await adaylariKaydet(s.adaylar.map((aday) => ({ aday })));
    expect(h).toMatchObject({ platform: "youtube", hariciKimlik: "UC_test", durum: "bagli", yenilemeBitis: null });
    expect(JSON.stringify(h)).not.toContain("yt-");
    const db = await veritabani();
    const [ham] = await db.select().from(sema.hesaplar);
    expect(ham!.erisim).toMatch(/^v1\./);
    expect(JSON.stringify(ham)).not.toContain("yt-erisim");
    await secimiSil(secim);
    expect(await secimiOku(secim)).toBeNull();
  });

  it("Google uygulaması 'Testing' durumundaysa iznin biteceği gün bilinir", async () => {
    dunya.youtube.yenilemeOmru = 604_799;
    const adres = new URL(await baglamayiBaslat("youtube", DONUS, null));
    const secim = await baglamayiTamamla("youtube", adres.searchParams.get("state")!, `kod.${adres.searchParams.get("code_challenge")}`);
    const bitis = new Date((await secimiOku(secim))!.adaylar[0]!.yenilemeBitis!);
    expect(Math.round((bitis.getTime() - Date.now()) / 86_400_000)).toBe(7);
  });

  it("başkasının durum koduyla ya da yanlış platformla dönüş kabul edilmez", async () => {
    const adres = new URL(await baglamayiBaslat("youtube", DONUS, null));
    await expect(baglamayiTamamla("youtube", "uydurma", "x")).rejects.toThrow(/süresi dolmuş/);
    await expect(baglamayiTamamla("tiktok", adres.searchParams.get("state")!, "x")).rejects.toThrow(/süresi dolmuş/);
  });

  it("TikTok: istenen izinler ayarlara göre değişir", async () => {
    let adres = new URL(await baglamayiBaslat("tiktok", DONUS, null));
    expect(adres.searchParams.get("scope")).toBe("user.info.basic,video.upload");
    expect(adres.searchParams.has("code_challenge")).toBe(false);
    await uygulamaKaydet("tiktok", { istemciKimligi: SAHTE_UYGULAMA.tiktok[0], secenekler: { istatistik: true, dogrudan: true, pkce: true } });
    adres = new URL(await baglamayiBaslat("tiktok", DONUS, null));
    expect(adres.searchParams.get("scope")).toBe("user.info.basic,video.upload,video.publish,video.list");
    expect(adres.searchParams.get("code_challenge")).toMatch(/^[0-9a-f]{64}$/);
    const secim = await baglamayiTamamla("tiktok", adres.searchParams.get("state")!, "kod");
    expect((await secimiOku(secim))!.adaylar[0]).toMatchObject({ hariciKimlik: "tt_open_1", ad: "Deneme TikTok" });
  });
});

describe("anahtar yenileme", () => {
  it("süresi dolan anahtar aynı anda beş yerden istense de bir kez yenilenir", async () => {
    const h = await hesapKoy("tiktok", { erisimBitis: new Date(Date.now() - 1000) });
    const u = await uygulamaGerekli("tiktok");
    const j = await Promise.all(Array.from({ length: 5 }, () => hesapJetonu(h, u)));
    expect(new Set(j).size).toBe(1);
    expect(dunya.gunluk.filter((x) => x.includes("oauth/token"))).toHaveLength(1);
    // TikTok yenileme anahtarını değiştirdi; ikinci yenileme de yeni anahtarla çalışmalı.
    const db = await veritabani();
    await db
      .update(sema.hesaplar)
      .set({ erisimBitis: new Date(0) })
      .where(eq(sema.hesaplar.id, h.id));
    const [taze] = await db.select().from(sema.hesaplar).where(eq(sema.hesaplar.id, h.id));
    expect(await hesapJetonu(taze!, u)).not.toBe(j[0]);
  });
});

describe("Meta", () => {
  it("tek jetonla sayfaları ve Instagram hesaplarını bulur", async () => {
    dunya.meta.instagram.push({ id: "178500", kullanici: "ikinci", ad: "Sayfasız IG", sayfa: null });
    const { adaylar, bilgi } = await metaJetonuKaydet(" EAA\ntest ");
    expect(bilgi).toMatchObject({ eksik: [], istatistikEksik: [], bitis: null });
    expect(adaylar.map((a) => [a.platform, a.kullaniciAdi ?? a.ad, a.erisim])).toEqual([
      ["facebook", "Deneme Sayfası", "EAAsayfa"],
      ["instagram", "@deneme", "EAAtest"],
      ["instagram", "@ikinci", "EAAtest"],
    ]);
    // Hesap seçiminde sayfa ile Instagram'ı aynı markada önermek buna dayanır.
    expect(adaylar[0]!.bilgi.instagram).toBe(adaylar[1]!.hariciKimlik);
    expect(dunya.ihlaller).toEqual([]);
  });

  it("süreli jetonu 60 günlüğe çevirir ve günlük turda kendisi yeniler", async () => {
    dunya.meta.jetonBitis = Math.floor(Date.now() / 1000) + 3600;
    const { adaylar, bilgi } = await metaJetonuKaydet("EAAtest");
    expect(Math.round((bilgi.bitis!.getTime() - Date.now()) / 86_400_000)).toBe(60);
    await adaylariKaydet(adaylar.map((aday) => ({ aday })));
    const ilk = await metaJetonuOku();
    expect(ilk).not.toBe("EAAtest");
    await metaJetonunuTazele();
    expect(await metaJetonuOku()).toBe(ilk);

    const db = await veritabani();
    const [u] = await db.select().from(sema.uygulamalar).where(eq(sema.uygulamalar.platform, "meta"));
    await db
      .update(sema.uygulamalar)
      .set({ secenekler: { ...u!.secenekler, jetonBitis: new Date(Date.now() + 5 * 86_400_000).toISOString() } })
      .where(eq(sema.uygulamalar.platform, "meta"));
    await metaJetonunuTazele();
    const yeni = await metaJetonuOku();
    expect(yeni).not.toBe(ilk);
    expect((await uygulamaDurumlari()).meta.jetonBitis!.getTime()).toBeGreaterThan(Date.now() + 50 * 86_400_000);
    const ig = (await db.select().from(sema.hesaplar).where(eq(sema.hesaplar.platform, "instagram")))[0]!;
    expect(await hesapJetonu(ig, await uygulamaGerekli("meta"))).toBe(yeni);
  });

  it("yanlış jetonları anlaşılır biçimde geri çevirir", async () => {
    await expect(metaJetonuKaydet("IGQabc")).rejects.toThrow(/sistem kullanıcısı/);
    await expect(metaJetonuKaydet("EAAyanlis")).rejects.toThrow(/geçerli saymıyor/);
    dunya.meta.jetonTuru = "PAGE";
    await expect(metaJetonuKaydet("EAAtest")).rejects.toThrow(/tek bir sayfaya/);
    dunya.meta.jetonTuru = "USER";
    dunya.meta.izinler = ["pages_show_list"];
    expect((await metaHesaplariniBul()).bilgi.eksik).toContain("instagram_content_publish");
    await uygulamaKaydet("meta", { istemciKimligi: SAHTE_UYGULAMA.meta[0], istemciSirri: "yanlis" });
    await expect(metaJetonuKaydet("EAAtest")).rejects.toThrow(/gizli anahtarı yanlış/);
  });

  it("uygulama kimliği değişince eski jeton unutulur, aynı kalınca korunur", async () => {
    await metaJetonuKaydet("EAAtest");
    await uygulamaKaydet("meta", { istemciKimligi: SAHTE_UYGULAMA.meta[0] });
    expect(await metaJetonuOku()).toBe("EAAtest");
    await uygulamaKaydet("meta", { istemciKimligi: "999", istemciSirri: "x" });
    expect(await metaJetonuOku()).toBeNull();
  });
});

describe("elle eklenen hesap ve kaldırma", () => {
  it("yalnızca adıyla eklenir, kaldırılınca listeden çıkar, yeniden eklenince geri gelir", async () => {
    const h = await elleHesapEkle({ platform: "tiktok", ad: "@Deneme.Hesap" });
    expect(h).toMatchObject({ ad: "Deneme.Hesap", kullaniciAdi: "@Deneme.Hesap", baglantiTuru: "elle", durum: "bagli" });
    await hesabiKapat(h.id);
    expect(await hesaplariGetir()).toEqual([]);
    expect((await elleHesapEkle({ platform: "tiktok", ad: "deneme.hesap" })).id).toBe(h.id);
    await expect(elleHesapEkle({ platform: "tiktok", ad: " @ " })).rejects.toThrow(/kullanıcı adını yaz/);
  });

  it("kaldırılan hesabın anahtarları silinir", async () => {
    const h = await hesapKoy("youtube");
    await hesabiKapat(h.id);
    const db = await veritabani();
    const [ham] = await db.select().from(sema.hesaplar).where(eq(sema.hesaplar.id, h.id));
    expect(ham).toMatchObject({ durum: "kapali", erisim: null, yenileme: null });
  });
});
