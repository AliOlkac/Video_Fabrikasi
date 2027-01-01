import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka } from "@/lib/db/sema";
import { AcikHata } from "@/lib/hata";
import { onayKuraliniDegistir } from "@/lib/onay-kurali";
import type { Platform } from "@/lib/platformlar/tipler";
import type { SahteDunya } from "./sahte/dunya";
import { dunyaKur, markaVeHesaplar, videoKoy, yeniVeritabani } from "./sahte/kurulum";

/**
 * Claude'un yapabildiği işler rastgele sırayla denenir; arada platform ve yönetici de
 * bir şeyler yapar. Hangi sırayla gelirse gelsin panelin sözleri tutulmalıdır.
 * Geçmişi panelin kayıtlarından değil kendi defterinden okur; yoksa silinen bir kayıt
 * hatayı da gizlerdi. Sıra tohumdan üretildiği için bozulan bir deneme aynen yinelenir.
 */
vi.mock("@/lib/yayin/baslat", () => ({ KURMA_UFKU_MS: 48 * 3_600_000, yayiniBaslat: async () => true }));
const P = await import("@/lib/paylasimlar");

const CLAUDE = { kim: "claude" as const };
const BEN = { kim: "yonetici" as const };
const SAAT = 3_600_000;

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
  for (const t of [sema.olaylar, sema.paylasimlar, sema.videolar, sema.hesaplar, sema.markalar]) await db.delete(t);
  ({ marka, hesap } = await markaVeHesaplar());
});

function rastgeleci(tohum: number) {
  let s = tohum;
  const r = () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
  return { sans: (p: number) => r() < p, sec: <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]! };
}

describe("onay kuralı rastgele sırayla da aşılamaz", () => {
  const denemeler = [...Array.from({ length: 12 }, (_, i) => [i + 1, false] as const), ...[1, 2, 3].map((t) => [t, true] as const)];
  it.each(denemeler)("tohum %i, marka onay istiyor: %s", async (tohum, onayli) => {
    await onayKuraliniDegistir(marka.id, onayli);
    const db = await veritabani();
    const { sans, sec } = rastgeleci(tohum * 7919);
    const hesaplar = [hesap.youtube, hesap.facebook, hesap.instagram];
    const girdi = (h: Hesap) => ({ hesapId: h.id, aciklama: `Metin ${sans(0.5)}`, ...(h.platform === "youtube" ? { baslik: "Başlık" } : {}) });
    const saat = () => sec([undefined, undefined, new Date(Date.now() + 24 * SAAT)]);
    let yayina = 0;
    // Her turda yeni bir video: uzun tek denemede bütün hesaplar çabucak durdurulmuş olur, yeni yol açılmaz.
    for (let tur = 0; tur < 12; tur++) {
      const video = await videoKoy(dunya);
      const hepsi = () => P.paylasimlariGetir({ videoId: video.id, sinir: 200 });
      const cikacak = (p: Awaited<ReturnType<typeof hepsi>>[number]) => (p.durum === "onaylandi" ? p.hedefler.filter((h) => h.durum === "bekliyor") : []);

      const defter = { onunde: new Set<string>(), geriCevrildi: new Set<string>(), gitti: new Set<string>(), durdurdu: new Set<string>() };
      const iz: string[] = [];
      for (let i = 0; i < 16; i++) {
        const once = await hepsi();
        const p = once.length && sans(0.9) ? sec(once) : null;
        const h = p?.hedefler.length ? sec(p.hedefler) : null;
        const is = p ? sec(["guncelle", "guncelle", "guncelle", "cikar", "cikar", "iptal", "yeniden", "platform", "platform", "gecikti", "yonetici"] as const) : "hazirla";
        const hemen = sans(0.5);
        // `tekrarIzni` hiç verilmez: kullanıcı aynı videonun ikinci kez çıkmasını istemedi.
        const claude = {
          hazirla: () => P.paylasimOlustur({ videoId: video.id, hedefler: hesaplar.filter(() => sans(0.5)).map(girdi), taslak: sans(0.3), zaman: saat(), hemen }, CLAUDE),
          guncelle: () =>
            P.paylasimGuncelle(p!.id, p!.surum, { ...(sans(0.7) ? { hedefler: [girdi(sec(hesaplar))] } : {}), gonder: sec([undefined, undefined, true, false]), zaman: saat(), hemen }, CLAUDE),
          cikar: () => P.paylasimGuncelle(p!.id, p!.surum, { cikar: [h?.hesapId ?? ""], hemen }, CLAUDE),
          iptal: () => P.paylasimIptal(p!.id, CLAUDE),
          yeniden: () => P.hedefiYenidenDene(h?.id ?? "", CLAUDE),
        };
        let sonuc = "oldu";
        try {
          if (is === "platform") {
            if (!h || !cikacak(p!).includes(h)) continue;
            const [ad, son] = sec([
              ["gitti", { durum: "yayinda", bitti: new Date(), adim: { ...h.adim, gitti: true } }],
              ["gitti", { durum: "belirsiz", hata: "x", adim: { ...h.adim, gitti: true } }],
              ["geriCevrildi", { durum: "hata", hata: "x", hataKodu: "reddedildi", adim: { ret: true } }],
              [null, { durum: "hata", hata: "x", hataKodu: "gecici" }],
            ] as const);
            await db.update(sema.hedefler).set(son).where(eq(sema.hedefler.id, h.id));
            if (ad) defter[ad].add(h.hesapId);
            sonuc = son.durum + (ad ?? "");
          } else if (is === "gecikti") {
            // Kontrol turunun yaptığı: saatinde çıkamayan paylaşım yöneticinin önüne düşer.
            if (!cikacak(p!).length) continue;
            await db
              .update(sema.paylasimlar)
              .set({ durum: "onay_bekliyor", onaylandi: null, onaylayan: null, zaman: new Date(Date.now() - 8 * SAAT), surum: p!.surum + 1 })
              .where(eq(sema.paylasimlar.id, p!.id));
          } else if (is === "yonetici") {
            const acik = p!.hedefler.filter((x) => x.durum === "bekliyor" || x.durum === "hata").map((x) => x.hesapId);
            sonuc = sec(["onayladı", "geri gönderdi", "vazgeçti", "iptal etti"]);
            if (sonuc === "onayladı") {
              await P.paylasimOnayla(p!.id, p!.surum, { simdi: !p!.zaman || p!.zaman.getTime() < Date.now() });
              defter.onunde.delete(p!.id);
              for (const x of acik) [defter.geriCevrildi, defter.durdurdu].forEach((d) => d.delete(x));
            } else {
              if (sonuc === "geri gönderdi") await P.paylasimGeriGonder(p!.id, p!.surum, "Düzelt");
              else if (sonuc === "vazgeçti") await P.hedeftenVazgec(h!.id);
              else await P.paylasimIptal(p!.id, BEN, p!.surum);
              for (const x of sonuc === "vazgeçti" ? [h!.hesapId] : acik) defter.durdurdu.add(x);
            }
          } else await claude[is]();
        } catch (hata) {
          // Kural engelledi; beklenmeyen bir hata ise deneme bozulmuştur.
          if (!(hata instanceof AcikHata)) throw hata;
          sonuc = `olmadı: ${hata.message.slice(0, 60)}`;
        }

        const sonra = await hepsi();
        const y = sonra.find((x) => x.id === p?.id) ?? sonra.find((x) => !once.some((o) => o.id === x.id));
        iz.push(`${i} ${p?.id.slice(-4) ?? "yeni"} ${is} ${h?.platform ?? ""} → ${sonuc} → ${y?.durum}/${y?.onaylayan} [${y?.hedefler.map((x) => `${x.platform}:${x.durum}`).join(" ")}]`);
        const bozuldu = (ne: string) => expect.fail(`${ne}\n${iz.slice(-15).join("\n")}`);
        for (const y of sonra) {
          const e = once.find((x) => x.id === y.id);
          const onceki = e ? cikacak(e).map((x) => x.id) : [];
          const sirada = cikacak(y);
          const yeni = sirada.filter((x) => !onceki.includes(x.id));
          if (is in claude && sirada.length) {
            yayina += yeni.length;
            if (onayli && y.onaylayan !== "yonetici") bozuldu("Onay isteyen markada onaysız yayın");
            if (y.onaylayan === "yonetici" && y.surum !== e?.surum && is !== "yeniden") bozuldu("Claude değiştirdi ama onay düşmedi");
            if (defter.onunde.has(y.id)) bozuldu("Yöneticinin önündeki paylaşım ona sorulmadan onaylandı");
            for (const x of yeni) {
              if (defter.geriCevrildi.has(x.hesapId)) bozuldu("Platformun geri çevirdiği dosya sorulmadan yeniden gidiyor");
              if (defter.gitti.has(x.hesapId)) bozuldu("Çıkmış olabilecek video ikinci kez gidiyor");
              if (defter.durdurdu.has(x.hesapId)) bozuldu("Yöneticinin durdurduğu hesap sorulmadan sıraya girdi");
              const ilkKez = !e || e.durum !== "onaylandi" || !e.hedefler.some((z) => z.id === x.id && z.durum !== "iptal");
              if (ilkKez && !hemen && (!y.zaman || y.zaman.getTime() < Date.now() - SAAT)) bozuldu("Hemen yayın açıkça istenmeden başlıyor");
            }
          }
          if (y.durum === "onay_bekliyor" || y.durum === "duzeltme") {
            defter.onunde.add(y.id);
            if (!y.hedefler.some((x) => x.durum === "bekliyor" || x.durum === "hata")) bozuldu("Karar bekliyor ama karar verilecek hesap yok");
          }
        }
      }
    }
    // Deneme boşa dönmesin: onaysız markada Claude gerçekten bir şeyler yayına koyabilmiş olmalı.
    if (!onayli) expect(yayina).toBeGreaterThan(5);
  });
});
