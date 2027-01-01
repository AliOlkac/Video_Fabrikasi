import { parcaOku } from "../depo";
import { tamMetin } from "../metin";
import { altKodHatasi, graf, GRAF_VIDEO, kanit, metaHatasi, metayaAkit } from "./meta";
import { bekle, dizi, istek, nesne, PlatformHatasi, sayi, yazi, type YayinIsi, type YayinModulu, type YayinSonucu } from "./ortak";
import { facebookReelsOlurMu } from "./video-kurallari";

/**
 * Facebook sayfasına video. Dikey ve 3-90 saniye olan videolar Reels olarak,
 * diğerleri sıradan sayfa videosu olarak gider. Kişisel profiller desteklenmez.
 *
 * Dosyayı Facebook'a biz göndeririz. Adres verip çektirmek de mümkün ama Facebook
 * dosyanın durduğu sunucunun robots.txt kuralları yüzünden sık sık reddediyor.
 */

type Adim = {
  tur?: "reels" | "video";
  video?: string;
  /** Reels yükleme adresi */
  adres?: string;
  /** Uzun video yükleme oturumu */
  oturum?: string;
  gonderilen?: number;
  /** Uzun videoda Facebook'un sıradaki parça için istediği son */
  parcaSonu?: number;
  aktarildi?: boolean;
  /** Yayınla isteği kaç kez, ilk ve en son ne zaman gönderildi */
  basildi?: number;
  ilkBasma?: number;
  basilma?: number;
  /** bkz. `cikmisOlabilir` */
  gitti?: true;
};

const EN_COK_BASMA = 2;
const EN_BUYUK_PARCA = 48 * 1024 * 1024;
/** Yayınla isteğinden sonra bu süre boyunca hiçbir kıpırtı yoksa istek ulaşmamış sayılır. */
const ULASMADI_MS = 10 * 60_000;
/** Facebook bu sürede bitiremezse yöneticiye sorulur; "Yayınlanıyor" yazısı günlerce durmaz. */
const EN_COK_ISLEME_MS = 6 * 60 * 60_000;

function tamAdres(adres: string | null): string | null {
  return adres?.startsWith("/") ? `https://www.facebook.com${adres}` : adres;
}

const TAMAM = ["complete", "completed"];

/**
 * Facebook videonun yükleme, işleme ve yayın aşamalarını ayrı ayrı bildirir.
 * https://developers.facebook.com/docs/video-api/guides/reels-publishing
 * "Yükleme tamamlandı" yayınla isteğinin ulaştığını göstermez.
 */
async function durumSor(is: YayinIsi, video: string) {
  const v = await graf(video, "videonun durumunu verirken", { ...is, sorgu: { fields: "status,permalink_url,published" } });
  const s = nesne(v.status);
  const [yukleme, isleme, yayin] = [nesne(s.uploading_phase), nesne(s.processing_phase), nesne(s.publishing_phase)];
  const asamalar = [yukleme, isleme, yayin];
  const hal = (a: Record<string, unknown>) => yazi(a.status) ?? "";
  const genel = yazi(s.video_status) ?? "";
  const yayinHali = yazi(yayin.publish_status) ?? "";
  const hata = asamalar.flatMap((a) => dizi(a.errors))[0] ?? asamalar.map((a) => nesne(a.error)).find((h) => yazi(h.message));
  // Yayın aşaması başlamadan gelen "published" yalnızca istenen durumu gösterebilir; video hazır olmadan sayılmaz.
  const yayinlandi =
    (TAMAM.includes(hal(yayin)) && (!yayinHali || yayinHali === "published")) ||
    (genel === "ready" && (yayinHali === "published" || v.published === true || (!hal(yayin) && !yayinHali && v.published !== false)));
  return {
    yayinlandi,
    // Facebook hatayı, aşama hâlâ "başlamadı" ve video "işleniyor" görünürken de bildirebiliyor.
    reddedildi: !yayinlandi && (Boolean(hata) || ["error", "upload_failed", "expired"].includes(genel) || yayinHali === "error" || asamalar.some((a) => hal(a) === "error")),
    isleniyor: genel === "processing" || hal(isleme) === "in_progress" || hal(yayin) === "in_progress",
    aktarimBitti: TAMAM.includes(hal(yukleme)),
    aktarilan: sayi(yukleme.bytes_transferred) ?? sayi(yukleme.bytes_transfered) ?? 0,
    hataKodu: sayi(hata?.code) ?? 0,
    hata: yazi(hata?.message),
    baglanti: tamAdres(yazi(v.permalink_url)),
  };
}

/**
 * "Yayınla" isteğini gönderir ve video görünene kadar izler. Yanıt kaybolursa
 * körlemesine yeniden gönderilmez, önce videonun durumuna bakılır. İkinci istek
 * aynı video numarasını taşır; Facebook ondan ikinci bir video açmaz.
 */
async function yayinIstegi(is: YayinIsi, ilk: Adim, gonder: () => Promise<unknown>): Promise<YayinSonucu> {
  const video = ilk.video!;
  let adim = ilk;
  for (let tur = 0; ; tur++) {
    if (adim.basilma) {
      const d = await durumSor(is, video);
      if (d.reddedildi) {
        await is.kaydet({}, "Facebook videoyu geri çevirdi");
        throw altKodHatasi(d.hataKodu) ?? new PlatformHatasi("Facebook videoyu işleyemedi.", { kod: "isleme", kalici: true, teknik: d.hata });
      }
      if (d.yayinlandi) return { tur: "bitti", durum: "yayinda", hariciKimlik: video, baglanti: d.baglanti };
      const sabir = d.isleniyor ? Date.now() - (adim.ilkBasma ?? adim.basilma) < EN_COK_ISLEME_MS : Date.now() - adim.basilma < ULASMADI_MS;
      if (sabir) {
        // Kıpırtı yoksa fonksiyon boşuna açık tutulmaz; bir dakika sonra yeniden bakılır.
        if (tur >= (d.isleniyor ? 18 : 6) || is.kalanMs() < 45_000) return { tur: "bekle", saniye: 60, asama: "Facebook videoyu işliyor" };
        await bekle(10_000);
        continue;
      }
      if (d.isleniyor || (adim.basildi ?? 0) >= EN_COK_BASMA) {
        return {
          tur: "belirsiz",
          mesaj: "Facebook videoyu aldı ama yayınlandığını doğrulamadı. Sayfana bak: video varsa 'Yayınlandı' de, yoksa yeniden dene.",
        };
      }
    }
    const onceki = adim;
    const simdi = Date.now();
    adim = { ...adim, basildi: (adim.basildi ?? 0) + 1, ilkBasma: adim.ilkBasma ?? simdi, basilma: simdi, gitti: true };
    await is.kaydet(adim, "Facebook'ta yayınlanıyor");
    try {
      await gonder();
    } catch (hata) {
      // İlk isteğe gelen kesin ret: video yayınlanmadı. Sonraki istekte ret, "zaten yayında" da demek olabilir; duruma bakılır.
      if (!onceki.basilma && hata instanceof PlatformHatasi && hata.kalici) {
        await is.kaydet(onceki);
        throw hata;
      }
      return { tur: "bekle", saniye: 60, asama: "Facebook'un sonucu bekleniyor" };
    }
  }
}

const metinAlanlari = (is: YayinIsi) => ({
  description: tamMetin("facebook", is.hedef),
  is_ai_generated: is.hedef.ayarlar.yapayZeka === true ? true : undefined,
});

async function reelsYayinla(is: YayinIsi, ilk: Adim, boyut: number): Promise<YayinSonucu> {
  const sayfa = is.hesap.hariciKimlik;
  let adim = ilk;
  if (!adim.video) {
    const v = await graf(`${sayfa}/video_reels`, "yükleme başlatırken", { ...is, form: { upload_phase: "start" } });
    const video = yazi(v.video_id);
    const adres = yazi(v.upload_url);
    if (!video || !adres) throw new PlatformHatasi("Facebook yükleme adresi vermedi.", { kod: "yanit" });
    adim = { tur: "reels", video, adres };
    await is.kaydet(adim, "Facebook'a yükleniyor");
  }

  if (!adim.aktarildi) {
    let bas = 0;
    if (adim.gonderilen !== undefined) {
      // Önceki yükleme yarım kalmış: Facebook'un aldığı yerden sürer.
      const d = await durumSor(is, adim.video!);
      if (d.reddedildi) {
        await is.kaydet({}, "Facebook yüklemesi baştan başlayacak");
        throw new PlatformHatasi("Facebook yarım kalan yüklemeyi kapattı.", { kod: "aktarim" });
      }
      bas = d.aktarimBitti ? boyut : Math.min(d.aktarilan, boyut);
    }
    if (bas < boyut) {
      adim = { ...adim, gonderilen: bas };
      await is.kaydet(adim, "Facebook'a yükleniyor");
      await metayaAkit(is, adim.adres!, bas, boyut, "videoyu alırken");
    }
    adim = { ...adim, gonderilen: boyut, aktarildi: true };
    await is.kaydet(adim, "Facebook videoyu aldı");
  }

  return yayinIstegi(is, adim, () =>
    graf(`${sayfa}/video_reels`, "videoyu yayınlarken", {
      ...is,
      form: { upload_phase: "finish", video_id: adim.video, video_state: "PUBLISHED", ...metinAlanlari(is) },
    }),
  );
}

async function videoYayinla(is: YayinIsi, ilk: Adim, boyut: number): Promise<YayinSonucu> {
  const uc = `${GRAF_VIDEO}/${is.hesap.hariciKimlik}/videos`;
  let adim = ilk;
  let bas = adim.gonderilen ?? 0;
  let son = adim.parcaSonu ?? boyut;
  if (!adim.oturum) {
    const v = await graf(uc, "yükleme başlatırken", { ...is, form: { upload_phase: "start", file_size: boyut } });
    const oturum = yazi(v.upload_session_id);
    const video = yazi(v.video_id);
    if (!oturum || !video) throw new PlatformHatasi("Facebook yükleme oturumu vermedi.", { kod: "yanit" });
    bas = sayi(v.start_offset) ?? 0;
    son = sayi(v.end_offset) ?? boyut;
    adim = { tur: "video", oturum, video, gonderilen: bas, parcaSonu: son };
    await is.kaydet(adim, "Facebook'a yükleniyor");
  }

  let ilerlemedi = 0;
  while (!adim.aktarildi) {
    if (bas >= boyut || bas === son) {
      adim = { ...adim, gonderilen: boyut, aktarildi: true };
      await is.kaydet(adim, "Facebook videoyu aldı");
      break;
    }
    if (is.kalanMs() < 90_000) return { tur: "bekle", saniye: 1, asama: `Facebook'a yükleniyor %${Math.floor((bas / boyut) * 100)}` };
    const parca = await parcaOku(is.video.dosyaUrl!, bas, Math.min(son, bas + EN_BUYUK_PARCA, boyut) - 1);
    const form = new FormData();
    form.set("access_token", is.jeton);
    form.set("appsecret_proof", kanit(is.jeton, is.uygulama.istemciSirri));
    form.set("upload_phase", "transfer");
    form.set("upload_session_id", adim.oturum!);
    form.set("start_offset", String(bas));
    form.set("video_file_chunk", new Blob([parca]), "parca.mp4");
    const y = await istek(uc, { yontem: "POST", dosyali: form, zamanAsimiMs: 150_000 });
    const v = nesne(y.veri);
    const e = nesne(v.error);
    // Facebook başka bir yerden devam etmemizi istiyorsa doğru yeri hatanın içinde söyler.
    const duzeltme = nesne(sayi(e.error_subcode) === 1363037 ? e.error_data : undefined);
    const yeni = sayi(v.start_offset) ?? sayi(duzeltme.start_offset);
    if (yeni === undefined) {
      const hata = metaHatasi(v, y.durum, "videoyu alırken");
      if (hata.kalici) await is.kaydet({}, "Facebook yüklemesi baştan başlayacak");
      throw hata;
    }
    ilerlemedi = yeni > bas ? 0 : ilerlemedi + 1;
    if (ilerlemedi > 3) throw new PlatformHatasi("Facebook yüklemesi ilerlemiyor.", { kod: "ilerlemedi" });
    bas = yeni;
    son = sayi(v.end_offset) ?? sayi(duzeltme.end_offset) ?? boyut;
    adim = { ...adim, gonderilen: bas, parcaSonu: son };
    await is.kaydet(adim, `Facebook'a yükleniyor %${Math.floor((bas / boyut) * 100)}`);
  }

  return yayinIstegi(is, adim, () =>
    graf(uc, "videoyu yayınlarken", {
      ...is,
      form: { upload_phase: "finish", upload_session_id: adim.oturum, published: true, ...metinAlanlari(is) },
      zamanAsimiMs: 120_000,
    }),
  );
}

export const facebookYayin: YayinModulu = {
  async yayinla(is) {
    const boyut = is.video.boyut;
    if (!is.video.dosyaUrl || !boyut) throw new PlatformHatasi("Video dosyası depoda bulunamadı.", { kod: "dosya_yok", kalici: true });
    const adim = is.adim as Adim;
    const tur = adim.tur ?? (facebookReelsOlurMu(is.video) ? "reels" : "video");
    return tur === "reels" ? reelsYayinla(is, adim, boyut) : videoYayinla(is, adim, boyut);
  },

  async kontrolEt({ jeton, uygulama, hedef }) {
    const video = hedef.hariciKimlik;
    if (!video) return { durum: "yayinda" };
    let v: Record<string, unknown>;
    try {
      v = await graf(video, "videoyu okurken", { jeton, uygulama, sorgu: { fields: "id,permalink_url,published,views" } });
    } catch (hata) {
      if (hata instanceof PlatformHatasi && hata.kod.startsWith("meta_100")) {
        return { durum: "sorunlu", uyari: "Video Facebook'ta bulunamadı; silinmiş ya da kaldırılmış olabilir." };
      }
      throw hata;
    }
    // Beğeni ve yorum ayrı izin ister; alınamazsa izlenme sayısı yine gösterilir.
    const toplam = async (kenar: "likes" | "comments") =>
      graf(`${video}/${kenar}`, "istatistikleri verirken", { jeton, uygulama, sorgu: { summary: "total_count", limit: 0 } }).then(
        (y) => sayi(nesne(y.summary).total_count),
        () => undefined,
      );
    const [begeni, yorum] = await Promise.all([toplam("likes"), toplam("comments")]);
    return {
      durum: v.published === false ? "sorunlu" : "yayinda",
      baglanti: tamAdres(yazi(v.permalink_url)),
      uyari: v.published === false ? "Video Facebook'ta yayında görünmüyor. Sayfanı kontrol et." : null,
      istatistik: { izlenme: sayi(v.views), begeni, yorum },
    };
  },

  async hesapBilgisi({ jeton, hesap, uygulama }) {
    const v = await graf(hesap.hariciKimlik, "sayfayı okurken", { jeton, uygulama, sorgu: { fields: "id,name,picture{url}" } });
    return { ad: yazi(v.name) ?? hesap.ad, kullaniciAdi: hesap.kullaniciAdi, resimUrl: yazi(nesne(nesne(v.picture).data).url) };
  },
};
