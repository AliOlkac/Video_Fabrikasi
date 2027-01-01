import { createHash } from "node:crypto";
import { dosyaOku, parcaOku } from "../depo";
import { hataMetni } from "../hata";
import { tamMetin } from "../metin";
import { YOUTUBE_GIZLILIKLERI } from "./secenekler";
import { dizi, istek, nesne, PlatformHatasi, sayi, yazi, type BaglantiModulu, type Yanit, type YayinIsi, type YayinModulu, type YayinSonucu } from "./ortak";

const YETKI = "https://accounts.google.com/o/oauth2/v2/auth";
const JETON = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/youtube/v3";
const YUKLEME = "https://www.googleapis.com/upload/youtube/v3/videos";
/** En çok 2 MB, JPG ya da PNG: https://developers.google.com/youtube/v3/docs/thumbnails/set */
const KAPAK = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
const EN_BUYUK_KAPAK = 2_000_000;

/**
 * Tek izin istenir: yükleme, istatistik ve kanal bilgisi bunun içindedir.
 * Tek izin olunca Google kutucuk göstermez, "hepsine izin ver" yeterli olur.
 */
const KAPSAM = "https://www.googleapis.com/auth/youtube";

/** Google parçaların 256 KB'ın katı olmasını ister. */
const PARCA = 8 * 1024 * 1024;

const YOUTUBE_KAPALI = "YouTube bağlantısı Google'da açılmamış. Kurulum > YouTube sayfasının 2. adımında Enable de, birkaç dakika bekleyip yeniden dene.";

const HATALAR: Record<string, string> = {
  uploadLimitExceeded: "Bu kanal YouTube'un günlük video sınırına ulaştı. 24 saat sonra yeniden dene.",
  quotaExceeded: "YouTube'un günlük kullanım sınırı doldu. Sınır her gün sabah saatlerinde yenilenir; sonra yeniden dene.",
  invalidTitle: "YouTube başlığı kabul etmedi. Başlık boş, 100 karakterden uzun ya da < > içeriyor olabilir.",
  invalidDescription: "YouTube açıklamayı kabul etmedi. Çok uzun ya da < > içeriyor olabilir.",
  invalidTags: "YouTube etiketleri kabul etmedi. Etiketleri kısalt.",
  invalidCategoryId: "YouTube seçilen kategoriyi kabul etmedi. Başka bir kategori seç.",
  youtubeSignupRequired: "Bu Google hesabında YouTube kanalı yok. Kanalın başka bir hesaptaysa Yeniden dene deyip onu seç; yoksa önce YouTube'da kanal aç.",
  accessNotConfigured: YOUTUBE_KAPALI,
  SERVICE_DISABLED: YOUTUBE_KAPALI,
  forbiddenPrivacySetting: "Bu kanal seçilen görünürlüğe izin vermiyor.",
};

const RED_NEDENLERI: Record<string, string> = {
  copyright: "telif hakkı",
  claim: "telif hakkı talebi",
  duplicate: "aynı video daha önce yüklenmiş",
  inappropriate: "topluluk kuralları",
  termsOfUse: "kullanım koşulları",
  length: "video süresi",
  legal: "yasal neden",
  trademark: "marka hakkı",
  uploaderAccountSuspended: "kanal askıda",
  uploaderAccountClosed: "kanal kapalı",
};

const yetki = (jeton: string) => ({ authorization: `Bearer ${jeton}` });

function googleHatasi(y: Yanit, neYaparken: string): PlatformHatasi {
  const h = nesne(nesne(y.veri).error);
  const neden =
    yazi(dizi(h.errors)[0]?.reason) ??
    dizi(h.details)
      .map((d) => yazi(d.reason))
      .find(Boolean) ??
    yazi(h.status) ??
    `http_${y.durum}`;
  if (y.durum === 401 && neden !== "youtubeSignupRequired") {
    return new PlatformHatasi("YouTube oturumu yenilenmeli.", { kod: "jeton" });
  }
  const bilinen = HATALAR[neden];
  if (bilinen) return new PlatformHatasi(bilinen, { kod: neden, kalici: true });
  if (neden === "insufficientPermissions" || neden === "ACCESS_TOKEN_SCOPE_INSUFFICIENT") {
    return new PlatformHatasi("YouTube izni eksik. Kanalı yeniden bağla.", { kod: neden, yenidenBagla: true });
  }
  const gecici = y.durum >= 500 || y.durum === 429 || neden === "rateLimitExceeded" || neden === "userRateLimitExceeded";
  return new PlatformHatasi(`YouTube ${neYaparken} sorun çıkardı.`, { kod: neden, kalici: !gecici, teknik: yazi(h.message)?.replace(/<[^>]*>/g, "") });
}

async function kanalimiGetir(jeton: string) {
  const y = await istek(`${API}/channels`, {
    sorgu: { part: "snippet,contentDetails,status", mine: true },
    basliklar: yetki(jeton),
  });
  if (y.durum !== 200) throw googleHatasi(y, "kanal bilgisini verirken");
  return dizi(nesne(y.veri).items).map((k) => {
    const s = nesne(k.snippet);
    const resimler = nesne(s.thumbnails);
    return {
      id: String(k.id),
      ad: yazi(s.title) ?? "YouTube kanalı",
      kullaniciAdi: yazi(s.customUrl),
      resimUrl: yazi(nesne(resimler.medium).url) ?? yazi(nesne(resimler.default).url),
      yuklemeler: yazi(nesne(nesne(k.contentDetails).relatedPlaylists).uploads),
      uzunVideo: yazi(nesne(k.status).longUploadsStatus),
    };
  });
}

export const youtubeBaglanti: BaglantiModulu = {
  yetkiAdresi({ uygulama, donus, durum, dogrulayici }) {
    const u = new URL(YETKI);
    u.search = new URLSearchParams({
      client_id: uygulama.istemciKimligi,
      redirect_uri: donus,
      response_type: "code",
      scope: KAPSAM,
      state: durum,
      access_type: "offline",
      prompt: "select_account consent",
      code_challenge: createHash("sha256").update(dogrulayici).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    return u.toString();
  },

  async adaylariAl({ uygulama, donus, kod, dogrulayici }) {
    const y = await istek(JETON, {
      form: {
        client_id: uygulama.istemciKimligi,
        client_secret: uygulama.istemciSirri,
        code: kod,
        redirect_uri: donus,
        grant_type: "authorization_code",
        code_verifier: dogrulayici,
      },
    });
    const v = nesne(y.veri);
    const erisim = yazi(v.access_token);
    if (y.durum !== 200 || !erisim) throw jetonHatasi(v, y.durum);
    const kapsamlar = (yazi(v.scope) ?? "").split(" ").filter(Boolean);
    if (!kapsamlar.includes(KAPSAM)) {
      throw new PlatformHatasi("YouTube izni verilmemiş. Yeniden bağla ve izin ekranında onay ver.", { kod: "izin", kalici: true });
    }
    const yenileme = yazi(v.refresh_token);
    if (!yenileme) {
      throw new PlatformHatasi("Google kalıcı izin vermedi. Bir kez daha bağlamayı dene.", { kod: "izin", kalici: true });
    }
    const kanallar = await kanalimiGetir(erisim);
    if (kanallar.length === 0) throw new PlatformHatasi(HATALAR.youtubeSignupRequired!, { kod: "kanal_yok", kalici: true });
    const simdi = Date.now();
    // Bu alan yalnızca süreli izinde gelir: Google uygulaması hâlâ "Testing" durumundadır.
    const omur = sayi(v.refresh_token_expires_in);
    return kanallar.map((k) => ({
      platform: "youtube" as const,
      hariciKimlik: k.id,
      ad: k.ad,
      kullaniciAdi: k.kullaniciAdi,
      resimUrl: k.resimUrl,
      erisim,
      erisimBitis: new Date(simdi + (sayi(v.expires_in) ?? 3600) * 1000).toISOString(),
      yenileme,
      yenilemeBitis: omur ? new Date(simdi + omur * 1000).toISOString() : null,
      kapsamlar,
      bilgi: { yuklemeler: k.yuklemeler, uzunVideo: k.uzunVideo },
    }));
  },

  async yenile(uygulama, eski) {
    if (!eski.yenileme) throw new PlatformHatasi("YouTube kanalını yeniden bağla.", { kod: "izin", yenidenBagla: true });
    const y = await istek(JETON, {
      form: {
        client_id: uygulama.istemciKimligi,
        client_secret: uygulama.istemciSirri,
        refresh_token: eski.yenileme,
        grant_type: "refresh_token",
      },
    });
    const v = nesne(y.veri);
    const erisim = yazi(v.access_token);
    if (y.durum !== 200 || !erisim) throw jetonHatasi(v, y.durum, true);
    const omur = sayi(v.refresh_token_expires_in);
    return {
      erisim,
      erisimBitis: new Date(Date.now() + (sayi(v.expires_in) ?? 3600) * 1000),
      yenileme: yazi(v.refresh_token) ?? undefined,
      yenilemeBitis: omur ? new Date(Date.now() + omur * 1000) : undefined,
    };
  },
};

function jetonHatasi(v: Record<string, unknown>, durum: number, yenileme = false): PlatformHatasi {
  const kod = yazi(v.error) ?? "jeton_alinamadi";
  if (kod === "invalid_grant") {
    return new PlatformHatasi("YouTube bağlantısının süresi dolmuş ya da izin geri alınmış. Kanalı yeniden bağla.", { kod, yenidenBagla: true });
  }
  if (yenileme && kod === "unauthorized_client") {
    // Anahtar doğru ama izin başka bir uygulamadan alınmış.
    return new PlatformHatasi("Google uygulaman değişmiş. Kanalı yeniden bağla.", { kod, yenidenBagla: true });
  }
  if (kod === "invalid_client" || kod === "unauthorized_client" || kod === "deleted_client") {
    return new PlatformHatasi("Google uygulamasının kimliği ya da gizli anahtarı yanlış. Kurulum ekranından düzelt.", { kod, kalici: true });
  }
  if (kod === "redirect_uri_mismatch") {
    return new PlatformHatasi("Google'daki yönlendirme adresi panelinkiyle aynı değil. Kurulum ekranındaki adresi kopyalayıp ekle.", { kod, kalici: true });
  }
  return new PlatformHatasi("Google izin vermedi. Biraz sonra yeniden dene; sürerse kanalı yeniden bağla.", { kod, kalici: durum < 500, teknik: yazi(v.error_description) ?? kod });
}

type Adim = {
  oturum?: string;
  gonderilen?: number;
  videoId?: string;
  gizlilik?: string;
  /** Kapak konamadıysa yöneticiye söylenecek cümle */
  kapakSorunu?: string;
  /** bkz. `cikmisOlabilir` */
  gitti?: true;
};

async function yayinla(is: YayinIsi): Promise<YayinSonucu> {
  let adim = is.adim as Adim;
  const { video, hedef } = is;
  const boyut = video.boyut;
  if (!boyut || !video.dosyaUrl) throw new PlatformHatasi("Video dosyası depoda bulunamadı.", { kod: "dosya_yok", kalici: true });
  const istenen = hedef.ayarlar.gizlilik ?? "public";

  // Önceki çalıştırma videoyu bitirip sonucu yazamadan kesildiyse yeniden yükleme yapılmaz.
  if (adim.videoId) return bitti(is, adim, istenen);
  /** Son parça önceki bir çalıştırmada gitti ve yanıtı alınamadı */
  const suphe = adim.gitti === true;

  const tur = video.tur ?? "video/mp4";
  if (!adim.oturum) {
    const y = await istek(YUKLEME, {
      yontem: "POST",
      sorgu: { uploadType: "resumable", part: "snippet,status", notifySubscribers: true },
      basliklar: { ...yetki(is.jeton), "x-upload-content-type": tur, "x-upload-content-length": String(boyut) },
      json: videoKaynagi(is, istenen),
    });
    const oturum = y.basliklar.get("location");
    if (y.durum !== 200 || !oturum) throw googleHatasi(y, "yükleme başlatırken");
    adim = { oturum, gonderilen: 0 };
    // Oturum adresi tek bayt gitmeden saklanır: yarım kalan yükleme buradan sürer.
    await is.kaydet(adim, "YouTube'a yükleniyor");
  }

  let konum = 0;
  let yanit = await oturumaSor(is.jeton, adim.oturum!, boyut);
  let ilerlemedi = 0;
  for (;;) {
    if (yanit.durum === 200 || yanit.durum === 201) {
      const v = nesne(yanit.veri);
      const videoId = yazi(v.id);
      if (!videoId) throw new PlatformHatasi("YouTube yüklemeyi bitirdi ama video numarası vermedi.", { kod: "yanit" });
      adim = { ...adim, videoId, gizlilik: yazi(nesne(v.status).privacyStatus) ?? undefined, gitti: true };
      await is.kaydet(adim, "YouTube videoyu aldı");
      return bitti(is, adim, istenen);
    }
    if (yanit.durum === 404 || yanit.durum === 410) return oturumBitti(is, adim, istenen);
    if (yanit.durum !== 308) {
      const hata = googleHatasi(yanit, "video yüklenirken");
      // Kesin ret: video açılmadı, sonraki deneme temiz başlar. Diğer durumlarda iz kalır ve önce oturuma sorulur.
      if (hata.kalici && !suphe) await is.kaydet({});
      throw hata;
    }

    const aralik = /bytes=0-(\d+)/.exec(yanit.basliklar.get("range") ?? "");
    const yeni = aralik ? Number(aralik[1]) + 1 : 0;
    ilerlemedi = yeni > konum ? 0 : ilerlemedi + 1;
    if (ilerlemedi > 4) throw new PlatformHatasi("YouTube yüklemesi ilerlemiyor.", { kod: "ilerlemedi" });
    konum = yeni;

    const yuzde = Math.floor((konum / boyut) * 100);
    // YouTube "eksik var" dediği için son parçanın izi, yeniden gönderilene kadar silinir.
    adim = { oturum: adim.oturum, gonderilen: konum };
    await is.kaydet(adim, `YouTube'a yükleniyor %${yuzde}`);
    if (is.kalanMs() < 45_000) return { tur: "bekle", saniye: 1, asama: `YouTube'a yükleniyor %${yuzde}` };

    const son: number = Math.min(konum + PARCA, boyut) - 1;
    const govde = await parcaOku(video.dosyaUrl, konum, son);
    if (govde.byteLength !== son - konum + 1) throw new PlatformHatasi("Video dosyası eksik okundu.", { kod: "dosya_eksik" });
    if (son + 1 === boyut) {
      adim = { ...adim, gitti: true };
      await is.kaydet(adim);
    }
    yanit = await istek(adim.oturum!, {
      yontem: "PUT",
      basliklar: { ...yetki(is.jeton), "content-type": tur, "content-range": `bytes ${konum}-${son}/${boyut}` },
      govde,
      zamanAsimiMs: 120_000,
    });
  }
}

/** Yüklemenin nerede kaldığını sorar. Bitmiş yüklemede ilk yanıtın aynısı gelir. */
function oturumaSor(jeton: string, oturum: string, boyut: number): Promise<Yanit> {
  return istek(oturum, {
    yontem: "PUT",
    basliklar: { ...yetki(jeton), "content-range": `bytes */${boyut}` },
    govde: new Uint8Array(0),
  });
}

/** Yükleme oturumu artık yok. Yeniden başlamadan önce video zaten gitmiş mi diye kanala bakılır. */
async function oturumBitti(is: YayinIsi, adim: Adim, istenen: string): Promise<YayinSonucu> {
  if (adim.gitti) {
    const bulunan = await yuklenenlerdeAra(is);
    if (!bulunan) {
      return {
        tur: "belirsiz",
        mesaj: "Video YouTube'a gönderildi ama sonuç öğrenilemedi. Kanalına bak: video varsa 'Yayınlandı' de, yoksa yeniden dene.",
      };
    }
    const biten = { ...adim, videoId: bulunan };
    await is.kaydet(biten);
    return bitti(is, biten, istenen);
  }
  await is.kaydet({}, "YouTube yüklemesi baştan başlıyor");
  return { tur: "bekle", saniye: 5, asama: "YouTube yüklemesi baştan başlıyor" };
}

async function yuklenenlerdeAra(is: YayinIsi): Promise<string | null> {
  const liste = yazi(is.hesap.bilgi.yuklemeler);
  if (!liste) return null;
  const y = await istek(`${API}/playlistItems`, {
    sorgu: { part: "snippet,contentDetails", playlistId: liste, maxResults: 15 },
    basliklar: yetki(is.jeton),
  });
  if (y.durum !== 200) throw googleHatasi(y, "yüklenen videoları listelerken");
  const basladi = (is.hedef.basladi ?? is.hedef.olusturuldu).getTime() - 5 * 60_000;
  for (const oge of dizi(nesne(y.veri).items)) {
    const s = nesne(oge.snippet);
    const zaman = Date.parse(yazi(s.publishedAt) ?? "");
    if (yazi(s.title) === is.hedef.baslik && zaman >= basladi) return yazi(nesne(oge.contentDetails).videoId);
  }
  return null;
}

function videoKaynagi(is: YayinIsi, gizlilik: string) {
  const { hedef } = is;
  const dil = hedef.ayarlar.dil ?? "tr";
  return {
    snippet: {
      title: hedef.baslik,
      description: tamMetin("youtube", hedef),
      tags: hedef.etiketler,
      categoryId: hedef.ayarlar.kategori ?? "22",
      defaultLanguage: dil,
      defaultAudioLanguage: dil,
    },
    // Görünürlük her zaman yazılır: boş bırakılırsa YouTube videoyu herkese açar.
    status: {
      privacyStatus: gizlilik,
      selfDeclaredMadeForKids: hedef.ayarlar.cocukIcin === true,
      containsSyntheticMedia: hedef.ayarlar.yapayZeka === true,
      embeddable: true,
      license: "youtube",
    },
  };
}

/** Yayın sonrası uyarılar; yükleme bitince de kontrolde de aynı cümleler yazılır. */
function gorunurlukUyarisi(gelen: string | null | undefined, istenen: string): string | null {
  if (!gelen || gelen === istenen) return null;
  return `Video YouTube'da "${YOUTUBE_GIZLILIKLERI[gelen] ?? gelen}" görünüyor. Beklediğin bu değilse YouTube Studio'dan değiştir.`;
}

async function bitti(is: YayinIsi, adim: Adim, istenen: string): Promise<YayinSonucu> {
  const videoId = adim.videoId!;
  const kapakSorunu = (await kapagiKoy(is, videoId)) ?? undefined;
  if (kapakSorunu) await is.kaydet({ ...adim, kapakSorunu });
  return {
    tur: "bitti",
    durum: "yayinda",
    hariciKimlik: videoId,
    baglanti: `https://youtu.be/${videoId}`,
    uyari: gorunurlukUyarisi(adim.gizlilik, istenen) ?? kapakSorunu,
  };
}

/**
 * Özellikle seçilmiş kapağı koyar; seçilmediyse YouTube videodan kendisi bir kare alır.
 * Video çoktan yayınlandığı için buradaki sorun yayını başarısız saymaz, yalnızca söylenir.
 */
async function kapagiKoy(is: YayinIsi, videoId: string): Promise<string | null> {
  const { kapakUrl, kapakSecildi } = is.video;
  if (!kapakUrl || !kapakSecildi) return null;
  try {
    const { veri, tur } = await dosyaOku(kapakUrl, EN_BUYUK_KAPAK);
    const y = await istek(KAPAK, {
      yontem: "POST",
      sorgu: { videoId, uploadType: "media" },
      basliklar: { ...yetki(is.jeton), "content-type": tur },
      govde: new Uint8Array(veri),
      zamanAsimiMs: 30_000,
    });
    if (y.durum === 200) return null;
    console.error("YouTube kapağı almadı:", videoId, y.durum, googleHatasi(y, "kapağı alırken").teknik ?? "");
    if (y.durum === 403) {
      return "Seçtiğin kapak YouTube'a konamadı. YouTube özel kapağı yalnızca telefonla doğrulanmış kanallarda kabul ediyor: youtube.com/verify adresinden doğrula, kapağı YouTube Studio'dan ekle.";
    }
  } catch (hata) {
    console.error("YouTube kapağı gönderilemedi:", videoId, hataMetni(hata));
  }
  return "Seçtiğin kapak YouTube'a konamadı. YouTube Studio'dan ekleyebilirsin.";
}

export const youtubeYayin: YayinModulu = {
  yayinla,

  async kontrolEt({ jeton, hedef }) {
    if (!hedef.hariciKimlik) return { durum: "yayinda" };
    const y = await istek(`${API}/videos`, {
      sorgu: { part: "status,statistics,processingDetails", id: hedef.hariciKimlik },
      basliklar: yetki(jeton),
    });
    if (y.durum !== 200) throw googleHatasi(y, "video durumunu verirken");
    const v = dizi(nesne(y.veri).items)[0];
    if (!v) return { durum: "sorunlu", uyari: "Video YouTube'da bulunamadı; silinmiş ya da kaldırılmış olabilir." };
    const durum = nesne(v.status);
    const yukleme = yazi(durum.uploadStatus);
    if (yukleme === "rejected") {
      const neden = yazi(durum.rejectionReason) ?? "";
      return { durum: "reddedildi", uyari: `YouTube videoyu yayına koymadı (${RED_NEDENLERI[neden] ?? "neden belirtmedi"}). Ayrıntısı YouTube Studio'da.` };
    }
    if (yukleme === "failed") return { durum: "reddedildi", uyari: "YouTube videoyu işleyemedi. Videoyu H.264 MP4 olarak yeniden dışa aktarıp yükle." };
    const st = nesne(v.statistics);
    return {
      durum: yazi(nesne(v.processingDetails).processingStatus) === "processing" ? "bekliyor" : "yayinda",
      uyari: gorunurlukUyarisi(yazi(durum.privacyStatus), hedef.ayarlar.gizlilik ?? "public") ?? (hedef.adim as Adim).kapakSorunu ?? null,
      istatistik: { izlenme: sayi(st.viewCount), begeni: sayi(st.likeCount), yorum: sayi(st.commentCount) },
    };
  },

  async hesapBilgisi({ jeton, hesap }) {
    const k = (await kanalimiGetir(jeton)).find((x) => x.id === hesap.hariciKimlik);
    if (!k) throw new PlatformHatasi("Bu bağlantı artık başka bir kanala ait. Kanalı yeniden bağla.", { kod: "kanal_degisti", yenidenBagla: true });
    return { ad: k.ad, kullaniciAdi: k.kullaniciAdi, resimUrl: k.resimUrl };
  },
};
