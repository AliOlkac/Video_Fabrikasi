"use server";

import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { IsKurali } from "@/lib/hata";
import { hesapAdi } from "@/lib/hesap-adi";
import { adaylariKaydet, baglamayiTamamla, eklileriYenile, elleAdiniDegistir, elleHesapEkle, hesabiKapat, hesapGetir, hesapGetirTam, metaHesaplariniBul, secimiOku, secimiSil } from "@/lib/hesaplar";
import { markaBulYaDaEkle, markaGetir } from "@/lib/markalar";
import { hesabiMarkayaBagla, onayaDonen } from "@/lib/onay-kurali";
import { adayAnahtari, platformMu } from "@/lib/platformlar/tipler";
import { hesabiKontrolEt } from "@/lib/yayin/supur";

/** Marka seçim alanını kimliğe çevirir; "yeni" seçildiyse markayı oluşturur. */
async function markayiCoz(secim: string, yeniAd: string): Promise<string | null> {
  if (!secim) return null;
  if (secim === "yeni") return (await markaBulYaDaEkle(yeniAd)).id;
  const m = await markaGetir(secim);
  if (!m) throw new IsKurali("Seçtiğin marka silinmiş. Sayfayı yenileyip yeniden seç.");
  return m.id;
}

/** İzin ekranından ya da Meta jetonundan gelen listeden seçilen hesapları ekler. */
export async function secilenleriEkle(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const secim = alan(form, "secim");
    const istenen = form.getAll("sec").map(String);
    if (istenen.length === 0) throw new IsKurali("Eklenecek hesabı işaretle.");
    const adaylar = secim ? (await secimiOku(secim))?.adaylar : (await metaHesaplariniBul()).adaylar;
    if (!adaylar) throw new IsKurali("Bu sayfanın süresi dolmuş. Hesaplar sayfasından yeniden başla.");
    const secilen = [];
    for (const aday of adaylar) {
      const anahtar = adayAnahtari(aday);
      if (!istenen.includes(anahtar)) continue;
      secilen.push({ aday, markaId: await markayiCoz(alan(form, `marka:${anahtar}`), alan(form, `markaAdi:${anahtar}`)) });
    }
    if (secilen.length === 0) throw new IsKurali("Seçtiğin hesap artık listede yok. Sayfayı yenileyip yeniden seç.");
    const eklenen = await adaylariKaydet(secilen);
    if (secim) await secimiSil(secim);
    return { mesaj: eklenen.length === 1 ? `${eklenen[0]!.ad} bağlandı.` : `${eklenen.length} hesap bağlandı.`, git: "/hesaplar" };
  });
}

export async function elleEkle(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const platform = alan(form, "platform");
    if (!platformMu(platform)) throw new IsKurali("Hesabın nerede olduğunu seç.");
    // Ad, markadan önce denetlenir: yanlış yazılan ad boş bir marka bırakmasın.
    const ad = hesapAdi(platform, alan(form, "ad"));
    const markaId = await markayiCoz(alan(form, "marka"), alan(form, "markaAdi") || ad);
    const h = await elleHesapEkle({ platform, ad, markaId });
    return { mesaj: `${h.kullaniciAdi ?? h.ad} eklendi.`, git: "/hesaplar" };
  });
}

export async function hesabiKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const h = await hesapGetir(alan(form, "id"));
    if (!h) throw new IsKurali("Hesap bulunamadı.");
    if (form.has("ad")) await elleAdiniDegistir(h, alan(form, "ad"));
    const donen = await hesabiMarkayaBagla(h.id, await markayiCoz(alan(form, "marka"), alan(form, "markaAdi")));
    return `Kaydedildi.${onayaDonen(donen)}`;
  });
}

export async function simdiKontrolEt(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const h = await hesapGetirTam(alan(form, "id"));
    if (!h) throw new IsKurali("Hesap bulunamadı.");
    const s = await hesabiKontrolEt(h);
    if (!s.tamam) throw new IsKurali(s.neden);
    return "Bağlantı çalışıyor.";
  });
}

export async function hesabiKaldir(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await hesabiKapat(alan(form, "id"));
    return { mesaj: "Hesap panelden kaldırıldı.", git: "/hesaplar" };
  });
}

/** İzin ekranından dönüldü: kodu hesaba çevirir, ekli hesabın iznini yeniler, yenisi için seçim ekranına götürür. */
export async function baglantiyiTamamla(y: { platform: string; durum: string; kod: string }): Promise<EylemSonucu> {
  return eylem(
    async () => {
      if (!platformMu(y.platform)) throw new IsKurali("Bu platform tanınmıyor.");
      const secim = await baglamayiTamamla(y.platform, String(y.durum), String(y.kod));
      const yenilenen = await eklileriYenile(secim);
      if (!yenilenen) return { git: `/hesaplar/sec?secim=${secim}` };
      return { mesaj: "Bu hesap zaten ekliydi, izni yenilendi.", git: yenilenen.length === 1 ? `/hesaplar/${yenilenen[0]!.id}` : "/hesaplar" };
    },
    { tazele: false },
  );
}
