"use server";

import { ayarOku } from "@/lib/ayarlar";
import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { gosterilecekHata, hataMetni, IsKurali, SurumDegisti } from "@/lib/hata";
import { paylasimFormu } from "@/lib/girdi";
import { kisalt } from "@/lib/metin";
import {
  hedefiTamamla,
  hedefiYenidenDene,
  hedeftenVazgec,
  paylasimGeriGonder,
  paylasimGetir,
  paylasimGuncelle,
  paylasimIptal,
  paylasimOlustur,
  paylasimOnayla,
  paylastimiGeriAl,
  uyariyiGordum,
  type PaylasimTam,
} from "@/lib/paylasimlar";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { metindenZamana, okunakliZamanda } from "@/lib/zaman";

const surumOku = (form: FormData) => Number(alan(form, "surum")) || 0;

/** Hangi paylaşımın onaylandığı mesajda yazar: kart o an yerini sıradakine bırakır. */
function onayMesaji(p: PaylasimTam, dilim: string): string {
  const elle = p.hedefler.every((h) => h.hesap.baglantiTuru === "elle");
  const ad = `"${kisalt(p.ad, 40)}" onaylandı`;
  if (p.zaman && p.zaman > new Date()) return `${ad}, ${okunakliZamanda(p.zaman, dilim)} ${elle ? "paylaşman için hazır olacak" : "yayınlanacak"}.`;
  return elle ? `${ad}, paylaşman için hazırlanıyor.` : `${ad}, yayın başlıyor.`;
}

/** Ekrandaki sürüm onaylanır. `simdi` gelirse planlanan saat beklenmez, `zaman` gelirse yeni saat kullanılır. */
export async function onayla(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const dilim = await ayarOku("saatDilimi");
    const yazilan = alan(form, "zaman");
    const zaman = yazilan ? metindenZamana(yazilan, dilim) : undefined;
    if (zaman === null) throw new IsKurali("Saati okuyamadım. Tarihi ve saati yeniden seç.");
    const p = await paylasimOnayla(alan(form, "id"), surumOku(form), { simdi: alan(form, "simdi") === "1", zaman });
    return onayMesaji(p, dilim);
  });
}

export async function geriGonder(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const p = await paylasimGeriGonder(alan(form, "id"), surumOku(form), alan(form, "not"));
    return p.yoneticiNotu ? "Geri gönderildi. Claude notunu görecek." : "Yayın durduruldu. Sen yeniden onaylayana kadar yayınlanmaz.";
  });
}

export async function iptalEt(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await paylasimIptal(alan(form, "id"), { kim: "yonetici" }, surumOku(form));
    return "Paylaşım iptal edildi.";
  });
}

export async function yenidenDene(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const hedefId = alan(form, "hedef");
    const p = await hedefiYenidenDene(hedefId, { kim: "yonetici" });
    return `${PLATFORM_ADI[p.hedefler.find((h) => h.id === hedefId)!.platform]} yeniden deneniyor.`;
  });
}

export async function paylastim(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const hedefId = alan(form, "hedef");
    const baglanti = alan(form, "baglanti");
    await hedefiTamamla(hedefId, baglanti);
    return baglanti.trim() ? "Bağlantı kaydedildi." : "Paylaşıldı olarak işaretlendi.";
  });
}

export async function geriAl(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await paylastimiGeriAl(alan(form, "hedef"));
    return "Geri alındı. Paylaşman yeniden bekleniyor.";
  });
}

/** Yayınlanan videonun uyarısı okundu; Masa'daki listeden kalkar. */
export async function gordum(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await uyariyiGordum(alan(form, "hedef"));
  });
}

export async function vazgec(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await hedeftenVazgec(alan(form, "hedef"));
    return "Bu hesap için vazgeçildi.";
  });
}

const YONETICI = { kim: "yonetici" } as const;
const ayni = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Yeni paylaşım ve düzenleme formu. `is`: onayla | kaydet | taslak */
export async function paylasimKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const okunan = paylasimFormu.safeParse(JSON.parse(alan(form, "veri") || "{}"));
    if (!okunan.success) throw new IsKurali("Form okunamadı. Metinlerin çok uzun olmadığına bakıp yeniden dene.");
    const y = okunan.data;
    const is = alan(form, "is");
    const dilim = await ayarOku("saatDilimi");
    const zaman = y.zaman ? metindenZamana(y.zaman, dilim) : null;
    if (y.zaman && !zaman) throw new IsKurali("Saati okuyamadım. Tarihi ve saati yeniden seç.");

    let p: PaylasimTam;
    if (y.id) {
      const eski = await paylasimGetir(y.id);
      if (!eski) throw new IsKurali("Paylaşım bulunamadı.");
      if (eski.surum !== y.surum) throw new SurumDegisti();
      const acik = eski.hedefler.filter((h) => h.durum === "bekliyor" || h.durum === "hata");
      // Yalnızca gerçekten değişen hesaplar gönderilir: dokunulmayan başarısız bir hesap kendiliğinden yeniden denenmez.
      const degisen = y.hedefler.filter((g) => {
        const h = acik.find((x) => x.hesapId === g.hesapId);
        if (!h) return true;
        const yeniAyar = { ...h.ayarlar, ...g.ayarlar };
        return (
          h.baslik !== g.baslik.trim() ||
          h.aciklama !== g.aciklama.trim() ||
          !ayni(h.etiketler, g.etiketler) ||
          Object.entries(yeniAyar).some(([k, v]) => (h.ayarlar[k as keyof typeof yeniAyar] ?? false) !== (v ?? false))
        );
      });
      const dakika = (d: Date | null) => (d ? Math.floor(d.getTime() / 60_000) : null);
      const zamanDegisti = dakika(zaman) !== dakika(eski.zaman);
      const cikar = acik.filter((h) => !y.hedefler.some((g) => g.hesapId === h.hesapId)).map((h) => h.hesapId);
      if (degisen.length || zamanDegisti || cikar.length) {
        p = (await paylasimGuncelle(y.id, eski.surum, { hedefler: degisen, cikar, ...(zamanDegisti ? { zaman } : {}), tekrarIzni: y.tekrarIzni }, YONETICI)).paylasim;
      } else {
        p = eski;
      }
    } else {
      p = (await paylasimOlustur({ videoId: y.videoId, zaman, hedefler: y.hedefler, taslak: is === "taslak", tekrarIzni: y.tekrarIzni }, YONETICI)).paylasim;
      // Düzeltilmiş dosya yeni paylaşımda; takılan eski hedef artık beklenen iş olarak durmasın.
      if (y.yerine) await hedeftenVazgec(y.yerine).catch((hata) => console.error("Eski hedef kapatılamadı:", hataMetni(hata)));
    }

    const git = `/paylasimlar/${p.id}`;
    if (is === "onayla" && p.durum !== "onaylandi") {
      try {
        p = await paylasimOnayla(p.id, p.surum, { simdi: !zaman });
      } catch (hata) {
        // Kayıt duruyor; form yeniden gönderilirse ikinci bir paylaşım açılmasın diye kaydın sayfasına gidilir.
        return { mesaj: `Kaydedildi ama onaylanamadı: ${gosterilecekHata(hata).mesaj}`, uyari: true, git };
      }
    }
    if (p.durum === "taslak") return { mesaj: "Taslak kaydedildi.", git };
    if (p.durum !== "onaylandi") return { mesaj: "Kaydedildi.", git };
    if (is === "kaydet") return { mesaj: "Değişiklikler kaydedildi.", git };
    if (y.id && !p.hedefler.some((h) => h.durum === "bekliyor" || h.durum === "yayinlaniyor")) return { mesaj: "Kaydedildi. Yayınlanacak başka hesap kalmadı.", git };
    return { mesaj: onayMesaji(p, dilim), git };
  });
}
