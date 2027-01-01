import { tamMetin } from "../metin";
import { altKodHatasi, ayniMetin, graf, INSTAGRAM_YUKLEME, metayaAkit } from "./meta";
import { bekle, dizi, nesne, PlatformHatasi, sayi, yazi, type HesapErisimi, type YayinIsi, type YayinModulu, type YayinSonucu } from "./ortak";

/**
 * Instagram Reels iki adımda yayınlanır: önce video "kapsayıcı" olarak hazırlanır,
 * sonra yayınlanır. Yayınla isteği hata dönse bile video çıkmış olabilir. Bu yüzden
 * hatadan sonra yeni kapsayıcı açılmaz; önce hesaba bakılır, sonra aynısı denenir.
 *
 * Videoyu Instagram adresinden kendisi çeker. Çekemezse sonraki denemede dosyayı
 * biz göndeririz (`yol: "dosya"`).
 */

type Adim = {
  yol?: "adres" | "dosya";
  kapsayici?: string;
  /** Dosya biz gönderiyorsak: aktarım bitti mi */
  aktarildi?: boolean;
  hazirlik?: number;
  /** Yayınla düğmesine kaç kez ve en son ne zaman basıldı */
  basildi?: number;
  basilma?: number;
  /** bkz. `cikmisOlabilir` */
  gitti?: true;
  gonderi?: string;
};

const EN_COK_BASMA = 2;
/** Instagram hazırlanan videoyu 24 saat saklar. */
const KAPSAYICI_OMRU_MS = 23 * 60 * 60_000;

async function durumSor(is: YayinIsi, kapsayici: string) {
  try {
    const v = await graf(kapsayici, "videonun durumunu verirken", { ...is, sorgu: { fields: "status_code,status" } });
    return { kod: yazi(v.status_code) ?? "", aciklama: yazi(v.status) ?? "" };
  } catch (hata) {
    // Yeni açılan kapsayıcı ilk dakikalarda "bulunamadı" diyebiliyor. İkincisi açılmaz, beklenir.
    if (hata instanceof PlatformHatasi && hata.kod === "meta_100_33") return { kod: "", aciklama: "" };
    throw hata;
  }
}

/** Yayınla denemesinden sonra hesapta aynı metinle yeni bir Reels var mı? */
async function hesaptaAra(is: HesapErisimi & { hedef: YayinIsi["hedef"] }, basildi: number): Promise<{ id: string; baglanti: string | null } | null> {
  const metin = tamMetin("instagram", is.hedef);
  const v = await graf(`${is.hesap.hariciKimlik}/media`, "son paylaşımları listelerken", {
    ...is,
    sorgu: { fields: "id,caption,timestamp,permalink,media_product_type", limit: 15 },
  });
  for (const m of dizi(v.data)) {
    const zaman = Date.parse(yazi(m.timestamp) ?? "");
    if (!(zaman >= basildi - 60_000)) continue;
    if (yazi(m.media_product_type) !== null && yazi(m.media_product_type) !== "REELS") continue;
    if (ayniMetin(yazi(m.caption) ?? "", metin)) return { id: String(m.id), baglanti: yazi(m.permalink) };
  }
  return null;
}

async function bitir(is: YayinIsi, gonderi: string, baglanti: string | null): Promise<YayinSonucu> {
  let adres = baglanti;
  if (!adres) {
    // Bağlantı alınamazsa yayın yine de başarılıdır; sonraki kontrol tamamlar.
    adres = await graf(gonderi, "bağlantıyı verirken", { ...is, sorgu: { fields: "permalink" } }).then(
      (v) => yazi(v.permalink),
      () => null,
    );
  }
  return { tur: "bitti", durum: "yayinda", hariciKimlik: gonderi, baglanti: adres };
}

/** Instagram videoyu verdiğimiz adresten çekemediğinde dönen kodlar */
const CEKEMEDI = new Set(["2207003", "2207052"]);

async function kapsayiciAc(is: YayinIsi, yol: "adres" | "dosya"): Promise<Adim> {
  const { hesap, video, hedef } = is;
  const sinir = dizi((await graf(`${hesap.hariciKimlik}/content_publishing_limit`, "paylaşım sınırını verirken", { ...is, sorgu: { fields: "config,quota_usage" } })).data)[0];
  const kullanilan = sayi(sinir?.quota_usage);
  const toplam = sayi(nesne(sinir?.config).quota_total);
  if (kullanilan !== undefined && toplam !== undefined && kullanilan >= toplam) {
    throw new PlatformHatasi(`Bu Instagram hesabı 24 saatlik paylaşım sınırına (${toplam}) ulaştı.`, { kod: "sinir", kalici: true });
  }
  const v = await graf(`${hesap.hariciKimlik}/media`, "videoyu alırken", {
    ...is,
    form: {
      media_type: "REELS",
      ...(yol === "adres" ? { video_url: video.dosyaUrl! } : { upload_type: "resumable" }),
      caption: tamMetin("instagram", hedef),
      share_to_feed: hedef.ayarlar.akistaGoster !== false,
      cover_url: video.kapakUrl ?? undefined,
      is_ai_generated: hedef.ayarlar.yapayZeka === true ? true : undefined,
    },
  });
  const kapsayici = yazi(v.id);
  if (!kapsayici) throw new PlatformHatasi("Instagram videoyu aldı ama numara vermedi.", { kod: "yanit" });
  return { yol, kapsayici, hazirlik: Date.now() };
}

async function yayinla(is: YayinIsi): Promise<YayinSonucu> {
  if (!is.video.dosyaUrl) throw new PlatformHatasi("Video dosyası depoda bulunamadı.", { kod: "dosya_yok", kalici: true });
  let adim = is.adim as Adim;
  if (adim.gonderi) return bitir(is, adim.gonderi, null);

  if (adim.yol === "dosya" && adim.kapsayici && !adim.aktarildi) {
    // Dosya yarıda kalmıştı. Instagram o arada yeri kapattıysa oraya göndermek hiç bitmez.
    const eski = Date.now() - (adim.hazirlik ?? 0) > KAPSAYICI_OMRU_MS;
    const kod = eski ? "EXPIRED" : (await durumSor(is, adim.kapsayici)).kod;
    if (kod === "FINISHED") adim = { ...adim, aktarildi: true };
    else if (kod === "ERROR" || kod === "EXPIRED") adim = { yol: "dosya" };
  }

  if (!adim.kapsayici) {
    const yol = adim.yol ?? "adres";
    try {
      adim = await kapsayiciAc(is, yol);
    } catch (hata) {
      if (yol !== "adres" || !(hata instanceof PlatformHatasi) || !CEKEMEDI.has(hata.kod)) throw hata;
      await is.kaydet({ yol: "dosya" });
      return { tur: "bekle", saniye: 1, asama: "Instagram'a dosya olarak yüklenecek" };
    }
    await is.kaydet(adim, "Instagram videoyu hazırlıyor");
  }
  if (adim.yol === "dosya" && !adim.aktarildi) {
    // Yarım kalan aktarım kimseye görünmez; aynı kapsayıcıya baştan gönderilir.
    await is.kaydet(adim, "Instagram'a yükleniyor");
    await metayaAkit(is, `${INSTAGRAM_YUKLEME}/${adim.kapsayici}`, 0, is.video.boyut!, "videoyu alırken");
    adim = { ...adim, aktarildi: true };
    await is.kaydet(adim, "Instagram videoyu hazırlıyor");
  }

  // Yarım kalan yayınla denemesi varsa önce hesaba bakılır.
  if (adim.basilma) {
    const bulunan = await hesaptaAra(is, adim.basilma);
    if (bulunan) {
      await is.kaydet({ ...adim, gonderi: bulunan.id });
      return bitir(is, bulunan.id, bulunan.baglanti);
    }
  }

  let d = await durumSor(is, adim.kapsayici!);
  while (d.kod === "IN_PROGRESS" || d.kod === "") {
    if (Date.now() - (adim.hazirlik ?? 0) > 90 * 60_000) {
      // Yayınla isteği gittiyse video çıkmış olabilir; yenisi hazırlanmaz, yöneticiye sorulur.
      if (adim.basilma) return belirsiz();
      await is.kaydet({ yol: adim.yol }, "Instagram hazırlığı tamamlayamadı");
      throw new PlatformHatasi("Instagram videoyu 90 dakikada hazırlayamadı.", { kod: "hazirlik" });
    }
    if (is.kalanMs() < 60_000) return { tur: "bekle", saniye: 60, asama: "Instagram videoyu hazırlıyor" };
    await bekle(15_000);
    d = await durumSor(is, adim.kapsayici!);
  }

  if (d.kod === "PUBLISHED") return sonucuBul(is, adim);
  if (d.kod === "EXPIRED") {
    if (adim.basilma) return belirsiz();
    await is.kaydet({ yol: adim.yol }, "Instagram hazırlığı baştan başlıyor");
    return { tur: "bekle", saniye: 1, asama: "Instagram hazırlığı baştan başlıyor" };
  }
  if (d.kod !== "FINISHED") {
    const alt = /\b(2207\d{3})\b/.exec(d.aciklama)?.[1];
    // Hazırlanamayan video hiç yayınlanmadı: sonraki deneme temiz başlayabilir.
    const cekemedi = adim.yol === "adres" && alt !== undefined && CEKEMEDI.has(alt);
    await is.kaydet(cekemedi ? { yol: "dosya" } : {}, "Instagram videoyu geri çevirdi");
    if (cekemedi) return { tur: "bekle", saniye: 1, asama: "Instagram'a dosya olarak yüklenecek" };
    // Nedeni söylenmeyen ret çoğu zaman Instagram'ın anlık sorunudur; bir kez daha denemeden vazgeçilmez.
    throw (alt && altKodHatasi(Number(alt))) || new PlatformHatasi("Instagram videoyu işleyemedi.", { kod: "isleme", kalici: is.hedef.deneme > 0, teknik: d.aciklama });
  }

  if ((adim.basildi ?? 0) >= EN_COK_BASMA) return belirsiz();
  adim = { ...adim, basildi: (adim.basildi ?? 0) + 1, basilma: Date.now(), gitti: true };
  await is.kaydet(adim, "Instagram'da yayınlanıyor");
  try {
    const v = await graf(`${is.hesap.hariciKimlik}/media_publish`, "videoyu yayınlarken", {
      ...is,
      form: { creation_id: adim.kapsayici },
      zamanAsimiMs: 120_000,
    });
    const gonderi = yazi(v.id);
    if (!gonderi) return sonucuBul(is, adim);
    await is.kaydet({ ...adim, gonderi });
    return bitir(is, gonderi, null);
  } catch (hata) {
    if (!(hata instanceof PlatformHatasi)) throw hata;
    const denenmedi: Adim = { yol: adim.yol, kapsayici: adim.kapsayici, aktarildi: adim.aktarildi, hazirlik: adim.hazirlik };
    const bulunan = await hesaptaAra(is, adim.basilma!).catch(() => null);
    if (bulunan) {
      await is.kaydet({ ...adim, gonderi: bulunan.id });
      return bitir(is, bulunan.id, bulunan.baglanti);
    }
    if (hata.kod === "2207027") {
      // Video henüz hazır değilmiş: bu deneme sayılmaz.
      await is.kaydet(denenmedi);
      return { tur: "bekle", saniye: 60, asama: "Instagram videoyu hazırlıyor" };
    }
    // "Yayınlandı da yanıtı kayboldu" ihtimali olan hatalarda önce hesaba yeniden bakılır.
    if (!hata.kalici || hata.kod.startsWith("meta_24")) return { tur: "bekle", saniye: 90, asama: "Instagram'ın sonucu bekleniyor" };
    // Kesin ret: yayınlanmadı. İstenmeyen içerik reddinde video yine de çıkmış olabildiği için iz bırakılır.
    if (hata.kod !== "2207051") await is.kaydet(denenmedi);
    throw hata;
  }
}

/** Instagram "yayınlandı" diyor; gönderinin numarası son paylaşımlardan bulunur. */
async function sonucuBul(is: YayinIsi, adim: Adim): Promise<YayinSonucu> {
  const bulunan = await hesaptaAra(is, adim.basilma ?? adim.hazirlik ?? Date.now()).catch(() => null);
  if (!bulunan) {
    return {
      tur: "bitti",
      durum: "yayinda",
      hariciKimlik: null,
      baglanti: null,
      uyari: "Instagram videoyu yayınladı ama bağlantısını henüz vermedi.",
    };
  }
  await is.kaydet({ ...adim, gonderi: bulunan.id });
  return bitir(is, bulunan.id, bulunan.baglanti);
}

function belirsiz(): YayinSonucu {
  return {
    tur: "belirsiz",
    mesaj: "Instagram videoyu aldı ama yayınlandığını doğrulamadı. Hesabına bak: video varsa 'Yayınlandı' de, yoksa yeniden dene.",
  };
}

async function sayilar({ jeton, uygulama }: HesapErisimi, gonderi: string) {
  const deger = (o: Record<string, unknown>) => sayi(nesne(o.total_value).value) ?? sayi(dizi(o.values)[0]?.value);
  try {
    const v = await graf(`${gonderi}/insights`, "istatistikleri verirken", {
      jeton,
      uygulama,
      sorgu: { metric: "views,likes,comments,shares,saved" },
    });
    const m = new Map(dizi(v.data).map((o) => [yazi(o.name), deger(o)]));
    return { izlenme: m.get("views"), begeni: m.get("likes"), yorum: m.get("comments"), paylasma: m.get("shares"), kaydetme: m.get("saved") };
  } catch (hata) {
    if (hata instanceof PlatformHatasi && hata.yenidenBagla) throw hata;
    return null; // İstatistik izni olmayabilir; beğeni ve yorum gönderinin kendisinden okunur.
  }
}

export const instagramYayin: YayinModulu = {
  yayinla,

  async kontrolEt(a) {
    let gonderi = a.hedef.hariciKimlik;
    if (!gonderi) {
      // Yayınlandığı biliniyor ama numarası alınamamıştı; son paylaşımlardan bulunur.
      const basilma = (a.hedef.adim as Adim).basilma;
      const bulunan = basilma ? await hesaptaAra(a, basilma) : null;
      if (!bulunan) return { durum: basilma ? "bekliyor" : "yayinda" };
      gonderi = bulunan.id;
    }
    let g: Record<string, unknown>;
    try {
      g = await graf(gonderi, "gönderiyi okurken", { ...a, sorgu: { fields: "id,permalink,like_count,comments_count" } });
    } catch (hata) {
      if (hata instanceof PlatformHatasi && hata.kod.startsWith("meta_100")) {
        return { durum: "sorunlu", uyari: "Gönderi Instagram'da bulunamadı; silinmiş ya da kaldırılmış olabilir." };
      }
      throw hata;
    }
    const s = await sayilar(a, gonderi);
    return {
      durum: "yayinda",
      hariciKimlik: gonderi,
      baglanti: yazi(g.permalink),
      ...(a.hedef.hariciKimlik ? {} : { uyari: null }),
      istatistik: { ...s, begeni: s?.begeni ?? sayi(g.like_count), yorum: s?.yorum ?? sayi(g.comments_count) },
    };
  },

  async hesapBilgisi({ jeton, hesap, uygulama }) {
    const v = await graf(hesap.hariciKimlik, "hesabı okurken", { jeton, uygulama, sorgu: { fields: "id,username,name,profile_picture_url" } });
    const kullanici = yazi(v.username);
    return {
      ad: yazi(v.name) ?? hesap.ad,
      kullaniciAdi: kullanici ? `@${kullanici}` : hesap.kullaniciAdi,
      resimUrl: yazi(v.profile_picture_url),
    };
  },
};
