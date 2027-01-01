import { createHash } from "node:crypto";
import { parcaOku } from "../depo";
import { tamMetin } from "../metin";
import { TIKTOK_GIZLILIKLERI } from "./secenekler";
import { bekle, dizi, istek, nesne, PlatformHatasi, sayi, yazi, type BaglantiModulu, type Uygulama, type Yanit, type YayinIsi, type YayinModulu, type YayinSonucu } from "./ortak";

/**
 * TikTok, kendi hesabına video atan araçlara "herkese açık" yayın izni vermiyor.
 * Bu yüzden varsayılan yol taslaktır: video TikTok uygulamasının gelen kutusuna
 * düşer, paylaş düğmesine telefonda basılır. "Doğrudan" yol yalnızca TikTok'un
 * denetiminden geçmiş uygulamalarda herkese açık çalışır.
 */

const YETKI = "https://www.tiktok.com/v2/auth/authorize/";
const API = "https://open.tiktokapis.com/v2";

const TEK_PARCA_SINIRI = 64_000_000;
const PARCA = 10_000_000;
/** Yükleme adresi 1 saat geçerlidir; biraz erken bırakılıp yenisi istenir. */
const ADRES_OMRU_MS = 55 * 60_000;
/** TikTok bu sürede sonuç bildirmezse yöneticiye sorulur; "Yayınlanıyor" yazısı günlerce durmaz. */
const EN_COK_ISLEME_MS = 6 * 60 * 60_000;

const HATALAR: Record<string, { mesaj: string; gecici?: boolean; bekleSn?: number }> = {
  rate_limit_exceeded: { mesaj: "TikTok çok sık istek yapıldığını söylüyor; birkaç dakika sonra yeniden denenecek.", gecici: true, bekleSn: 120 },
  spam_risk_too_many_pending_share: {
    mesaj: "TikTok gelen kutusunda paylaşılmamış 5 taslak var. Birkaçını TikTok uygulamasından paylaş ya da sil, sonra yeniden dene.",
  },
  spam_risk_too_many_posts: { mesaj: "Bu hesap TikTok'un günlük paylaşım sınırına ulaştı. 24 saat sonra yeniden dene." },
  spam_risk_user_banned_from_posting: { mesaj: "TikTok bu hesabın paylaşım yapmasını durdurmuş. TikTok uygulamasından hesabı kontrol et." },
  reached_active_user_cap: { mesaj: "TikTok uygulaman bugünkü kullanıcı sınırına ulaştı. Yarın yeniden dene." },
  unaudited_client_can_only_post_to_private_accounts: {
    mesaj: "TikTok uygulaman denetimden geçmediği için doğrudan yayın yalnızca gizli hesaplarda çalışır. Bu hesap için 'Taslak' yolunu kullan.",
  },
  privacy_level_option_mismatch: { mesaj: "TikTok seçilen görünürlüğü bu hesap için kabul etmiyor. Başka bir görünürlük seç." },
  invalid_file_upload: { mesaj: "TikTok video dosyasını kabul etmedi. Dosya MP4 ya da MOV olmalı." },
  internal_error: { mesaj: "TikTok kendi tarafında bir sorun yaşıyor.", gecici: true },
};

const BASARISIZ: Record<string, string> = {
  file_format_check_failed: "TikTok video biçimini kabul etmedi. H.264 MP4 olarak dışa aktarıp yeniden dene.",
  duration_check_failed: "Videonun süresi TikTok'un bu hesaba tanıdığı sınırın dışında.",
  frame_rate_check_failed: "Videonun kare hızı TikTok sınırının dışında (23-60 kare/saniye olmalı).",
  picture_size_check_failed: "Videonun boyutları TikTok sınırının dışında (en az 360 piksel olmalı).",
  publish_cancelled: "Paylaşım TikTok uygulamasında iptal edilmiş.",
  auth_removed: "TikTok izni kaldırılmış. Hesabı yeniden bağla.",
  spam_risk_too_many_posts: "Bu hesap TikTok'un günlük paylaşım sınırına ulaştı.",
  spam_risk_user_banned_from_posting: "TikTok bu hesabın paylaşım yapmasını durdurmuş.",
  spam_risk_text: "TikTok metindeki bir ifadeyi riskli buldu. Metni değiştirip yeniden dene.",
  spam_risk: "TikTok bu paylaşımı riskli buldu.",
};

const yetki = (jeton: string) => ({ authorization: `Bearer ${jeton}` });

export function tiktokKapsamlari(uygulama: Uygulama): string[] {
  return ["user.info.basic", "video.upload", ...(uygulama.secenekler.dogrudan === true ? ["video.publish"] : []), ...(uygulama.secenekler.istatistik === true ? ["video.list"] : [])];
}

/** TikTok, HTTP 200 ile de hata dönebilir; başarı yalnızca `error.code = "ok"` demektir. */
function veriAl(y: Yanit, neYaparken: string): Record<string, unknown> {
  const v = nesne(y.veri);
  const h = nesne(v.error);
  const kod = yazi(h.code) ?? (y.durum === 200 ? "ok" : `http_${y.durum}`);
  if (kod === "ok" && y.durum < 400) return nesne(v.data);
  if (kod === "access_token_invalid" || y.durum === 401) throw new PlatformHatasi("TikTok oturumu yenilenmeli.", { kod: "jeton" });
  if (kod === "scope_not_authorized" || kod === "scope_permission_missed") {
    throw new PlatformHatasi("TikTok izni eksik. Hesabı yeniden bağla ve bütün izinleri açık bırak.", { kod, yenidenBagla: true });
  }
  const bilinen = HATALAR[kod];
  if (bilinen) throw new PlatformHatasi(bilinen.mesaj, { kod, kalici: !bilinen.gecici, bekleSn: bilinen.bekleSn });
  throw new PlatformHatasi(`TikTok ${neYaparken} sorun çıkardı.`, { kod, kalici: y.durum < 500 && y.durum !== 429, teknik: yazi(h.message) });
}

/** Yetki ekranı isteğe bağlı olarak SHA-256'nın onaltılık hâlini ister (alışılmış base64url değil). */
const meydanOkuma = (dogrulayici: string) => createHash("sha256").update(dogrulayici).digest("hex");

async function jetonAl(uygulama: Uygulama, form: Record<string, string>) {
  const y = await istek(`${API}/oauth/token/`, {
    form: { client_key: uygulama.istemciKimligi, client_secret: uygulama.istemciSirri, ...form },
  });
  const v = nesne(y.veri);
  const erisim = yazi(v.access_token);
  if (y.durum !== 200 || !erisim) {
    const kod = yazi(v.error) ?? `http_${y.durum}`;
    if (kod === "invalid_grant" || kod === "access_denied") {
      throw new PlatformHatasi("TikTok bağlantısının süresi dolmuş ya da izin geri alınmış. Hesabı yeniden bağla.", { kod, yenidenBagla: true });
    }
    if (kod === "invalid_client") {
      throw new PlatformHatasi("TikTok uygulamasının anahtarı ya da gizli anahtarı yanlış. Kurulum ekranından düzelt.", { kod, kalici: true });
    }
    throw new PlatformHatasi("TikTok izin vermedi. Biraz sonra yeniden dene.", { kod, kalici: y.durum < 500, teknik: yazi(v.error_description) ?? kod });
  }
  const simdi = Date.now();
  const yenilemeOmru = sayi(v.refresh_expires_in);
  return {
    erisim,
    erisimBitis: new Date(simdi + (sayi(v.expires_in) ?? 7200) * 1000),
    yenileme: yazi(v.refresh_token),
    yenilemeBitis: yenilemeOmru ? new Date(simdi + yenilemeOmru * 1000) : null,
    kapsamlar: (yazi(v.scope) ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean),
  };
}

async function hesabimiGetir(jeton: string) {
  const y = await istek(`${API}/user/info/`, {
    sorgu: { fields: "open_id,avatar_url,display_name" },
    basliklar: yetki(jeton),
  });
  const u = nesne(veriAl(y, "hesap bilgisini verirken").user);
  const kimlik = yazi(u.open_id);
  if (!kimlik) throw new PlatformHatasi("TikTok hesap bilgisini vermedi.", { kod: "yanit" });
  return { kimlik, ad: yazi(u.display_name) ?? "TikTok hesabı", resimUrl: yazi(u.avatar_url) };
}

export const tiktokBaglanti: BaglantiModulu = {
  yetkiAdresi({ uygulama, donus, durum, dogrulayici }) {
    const u = new URL(YETKI);
    u.search = new URLSearchParams({
      client_key: uygulama.istemciKimligi,
      response_type: "code",
      scope: tiktokKapsamlari(uygulama).join(","),
      redirect_uri: donus,
      state: durum,
      // Tarayıcıda açık hesap sessizce bağlanmasın, izin ekranı her seferinde görünsün.
      disable_auto_auth: "1",
      ...(uygulama.secenekler.pkce === true ? { code_challenge: meydanOkuma(dogrulayici), code_challenge_method: "S256" } : {}),
    }).toString();
    return u.toString();
  },

  async adaylariAl({ uygulama, donus, kod, dogrulayici }) {
    const j = await jetonAl(uygulama, {
      code: kod,
      grant_type: "authorization_code",
      redirect_uri: donus,
      ...(uygulama.secenekler.pkce === true ? { code_verifier: dogrulayici } : {}),
    });
    if (!j.kapsamlar.includes("video.upload")) {
      throw new PlatformHatasi("TikTok video yükleme izni verilmemiş. Yeniden bağla ve izinleri açık bırak.", { kod: "izin", kalici: true });
    }
    if (!j.yenileme) throw new PlatformHatasi("TikTok kalıcı izin vermedi. Bir kez daha bağlamayı dene.", { kod: "izin", kalici: true });
    const h = await hesabimiGetir(j.erisim);
    return [
      {
        platform: "tiktok" as const,
        hariciKimlik: h.kimlik,
        ad: h.ad,
        kullaniciAdi: null,
        resimUrl: h.resimUrl,
        erisim: j.erisim,
        erisimBitis: j.erisimBitis.toISOString(),
        yenileme: j.yenileme,
        yenilemeBitis: j.yenilemeBitis?.toISOString() ?? null,
        kapsamlar: j.kapsamlar,
        bilgi: {},
      },
    ];
  },

  async yenile(uygulama, eski) {
    if (!eski.yenileme) throw new PlatformHatasi("TikTok hesabını yeniden bağla.", { kod: "izin", yenidenBagla: true });
    const j = await jetonAl(uygulama, { grant_type: "refresh_token", refresh_token: eski.yenileme });
    return {
      erisim: j.erisim,
      erisimBitis: j.erisimBitis,
      yenileme: j.yenileme ?? undefined,
      yenilemeBitis: j.yenilemeBitis ?? undefined,
    };
  },
};

type Adim = {
  yayinKimligi?: string;
  adres?: string;
  gonderilen?: number;
  /** Yükleme adresinin alındığı an */
  basladi?: number;
  /** Dosyanın tamamının gittiği an */
  yuklendi?: number;
  /** bkz. `cikmisOlabilir` */
  gitti?: true;
};

/** Son parça, artan kısmı da taşıdığı için diğerlerinden büyük olabilir. */
export function parcaPlani(boyut: number): { parca: number; adet: number } {
  if (boyut <= TEK_PARCA_SINIRI) return { parca: boyut, adet: 1 };
  return { parca: PARCA, adet: Math.floor(boyut / PARCA) };
}

async function dogrudanAyarlari(is: YayinIsi) {
  if (!is.hesap.kapsamlar.includes("video.publish")) {
    throw new PlatformHatasi("Bu TikTok hesabı doğrudan yayına izinli bağlanmamış. 'Taslak' yolunu seç ya da hesabı yeniden bağla.", {
      kod: "izin",
      kalici: true,
    });
  }
  const y = await istek(`${API}/post/publish/creator_info/query/`, { yontem: "POST", basliklar: yetki(is.jeton), json: {} });
  const b = veriAl(y, "hesap ayarlarını verirken");
  const secenekler = Array.isArray(b.privacy_level_options) ? b.privacy_level_options.map(String) : [];
  const a = is.hedef.ayarlar;
  if (!a.gizlilik || !secenekler.includes(a.gizlilik)) {
    const adlar = secenekler.map((s) => TIKTOK_GIZLILIKLERI[s] ?? s).join(", ");
    throw new PlatformHatasi(`TikTok için görünürlük seçilmeli. Bu hesapta seçilebilenler: ${adlar}.`, { kod: "gizlilik", kalici: true });
  }
  const enUzun = sayi(b.max_video_post_duration_sec);
  if (enUzun && is.video.sureSn && is.video.sureSn > enUzun) {
    throw new PlatformHatasi(`Bu TikTok hesabı en fazla ${enUzun} saniyelik video paylaşabiliyor.`, { kod: "sure", kalici: true });
  }
  return {
    title: tamMetin("tiktok", is.hedef),
    privacy_level: a.gizlilik,
    disable_comment: a.yorum === false || b.comment_disabled === true,
    disable_duet: a.duet === false || b.duet_disabled === true,
    disable_stitch: a.dikis === false || b.stitch_disabled === true,
    brand_content_toggle: a.markaIcerigi === true,
    brand_organic_toggle: a.kendiMarkam === true,
    is_aigc: a.yapayZeka === true,
  };
}

async function durumSor(jeton: string, yayinKimligi: string) {
  const y = await istek(`${API}/post/publish/status/fetch/`, { basliklar: yetki(jeton), json: { publish_id: yayinKimligi } });
  const v = veriAl(y, "gönderi durumunu verirken");
  return {
    durum: yazi(v.status) ?? "",
    neden: yazi(v.fail_reason) ?? "",
    yuklenen: sayi(v.uploaded_bytes),
    // Numara 2^53'ten büyük olabildiği için JSON sayısı yerine ham metinden okunur.
    gonderi: /"publicaly_available_post_id"\s*:\s*\[\s*"?(\d+)"?/.exec(y.metin)?.[1] ?? null,
  };
}

/**
 * Yarım kalan yüklemede sıradaki parçanın yeri; neyi aldığını TikTok'un kendisi söyler.
 * Dosyanın tamamı gittiyse `boyut` döner ve yalnızca sonuç beklenir. Sürdürülemiyorsa null.
 */
async function kalinanYer(is: YayinIsi, adim: Adim, boyut: number, plan: { parca: number; adet: number }): Promise<number | null> {
  let d: Awaited<ReturnType<typeof durumSor>>;
  try {
    d = await durumSor(is.jeton, adim.yayinKimligi!);
  } catch (hata) {
    if (!adim.gitti && hata instanceof PlatformHatasi && hata.kod === "invalid_publish_id") return null;
    throw hata;
  }
  const alinan = d.yuklenen ?? adim.gonderilen ?? 0;
  if (d.durum !== "PROCESSING_UPLOAD" || alinan >= boyut) return boyut;
  if (Date.now() - (adim.basladi ?? 0) > ADRES_OMRU_MS) return null;
  return Math.min(Math.floor(alinan / plan.parca), plan.adet - 1) * plan.parca;
}

async function yayinla(is: YayinIsi): Promise<YayinSonucu> {
  const { video, hedef } = is;
  const boyut = video.boyut;
  if (!boyut || !video.dosyaUrl) throw new PlatformHatasi("Video dosyası depoda bulunamadı.", { kod: "dosya_yok", kalici: true });
  const tur = video.tur ?? "video/mp4";
  const plan = parcaPlani(boyut);
  let adim = is.adim as Adim;

  if (adim.yayinKimligi && (adim.gonderilen ?? 0) < boyut) {
    const yer = await kalinanYer(is, adim, boyut, plan);
    // Dosyanın hepsi gitmediği için yarım kalan yükleme kimseye görünmez; baştan başlamak güvenlidir.
    adim = yer === null ? {} : { ...adim, gonderilen: yer };
  }

  if (!adim.yayinKimligi) {
    const dogrudan = hedef.ayarlar.mod === "dogrudan";
    const kaynak = { source: "FILE_UPLOAD", video_size: boyut, chunk_size: plan.parca, total_chunk_count: plan.adet };
    const y = await istek(`${API}/post/publish/${dogrudan ? "video" : "inbox/video"}/init/`, {
      basliklar: yetki(is.jeton),
      json: dogrudan ? { post_info: await dogrudanAyarlari(is), source_info: kaynak } : { source_info: kaynak },
    });
    const v = veriAl(y, "yükleme başlatırken");
    const yayinKimligi = yazi(v.publish_id);
    const adres = yazi(v.upload_url);
    if (!yayinKimligi || !adres) throw new PlatformHatasi("TikTok yükleme adresi vermedi.", { kod: "yanit" });
    adim = { yayinKimligi, adres, gonderilen: 0, basladi: Date.now() };
    await is.kaydet(adim, "TikTok'a yükleniyor");
  }

  let duzeltme = 0;
  while ((adim.gonderilen ?? 0) < boyut) {
    if (is.kalanMs() < 60_000) return { tur: "bekle", saniye: 1, asama: "TikTok'a yükleniyor" };
    const bas = adim.gonderilen ?? 0;
    const sira = Math.floor(bas / plan.parca);
    const son = sira >= plan.adet - 1 ? boyut - 1 : bas + plan.parca - 1;
    const govde = await parcaOku(video.dosyaUrl, bas, son);
    if (govde.byteLength !== son - bas + 1) throw new PlatformHatasi("Video dosyası eksik okundu.", { kod: "dosya_eksik" });
    const sonParca = son === boyut - 1;
    const onceGitmisti = adim.gitti === true;
    if (sonParca && !onceGitmisti) {
      // Son parça ulaşınca TikTok videoyu kendiliğinden işler; bundan sonra sormadan baştan başlanmaz.
      adim = { ...adim, gitti: true };
      await is.kaydet(adim);
    }
    const y = await istek(adim.adres!, {
      yontem: "PUT",
      basliklar: { "content-type": tur, "content-range": `bytes ${bas}-${son}/${boyut}` },
      govde,
      zamanAsimiMs: Math.min(240_000, is.kalanMs() + 60_000),
    });
    // Sunucunun anlık sorunu: aynı yükleme, TikTok'un aldığı yerden sürer.
    if (y.durum >= 500) throw new PlatformHatasi("TikTok video parçasını alamadı.", { kod: "parca", teknik: `HTTP ${y.durum}` });
    if (y.durum < 200 || y.durum >= 300) {
      const yer = y.durum === 416 && ++duzeltme <= 3 ? await kalinanYer(is, adim, boyut, plan) : null;
      if (yer !== null && yer !== bas) {
        adim = { ...adim, gonderilen: yer, ...(yer < boyut ? { gitti: undefined } : {}) };
        continue;
      }
      if (!onceGitmisti) await is.kaydet({}, "TikTok yüklemesi baştan başlayacak");
      throw new PlatformHatasi("TikTok video parçasını kabul etmedi.", { kod: "parca", teknik: `HTTP ${y.durum}` });
    }
    adim = { ...adim, gonderilen: son + 1, ...(sonParca ? { yuklendi: Date.now() } : {}) };
    await is.kaydet(adim, `TikTok'a yükleniyor %${Math.floor(((son + 1) / boyut) * 100)}`);
  }

  if (!adim.yuklendi) {
    adim = { ...adim, yuklendi: Date.now(), gitti: true };
    await is.kaydet(adim, "TikTok videoyu işliyor");
  }
  for (let i = 0; i < 12; i++) {
    const d = await durumSor(is.jeton, adim.yayinKimligi!);
    if (d.durum === "SEND_TO_USER_INBOX") {
      return { tur: "bitti", durum: "gelen_kutusunda", hariciKimlik: adim.yayinKimligi!, baglanti: null };
    }
    if (d.durum === "PUBLISH_COMPLETE") {
      return { tur: "bitti", durum: "yayinda", hariciKimlik: d.gonderi ?? adim.yayinKimligi!, baglanti: null };
    }
    if (d.durum === "FAILED") {
      await is.kaydet({}, "TikTok videoyu geri çevirdi");
      throw new PlatformHatasi(BASARISIZ[d.neden] ?? "TikTok videoyu işleyemedi.", {
        kod: d.neden || "basarisiz",
        teknik: d.neden,
        kalici: d.neden !== "internal" && d.neden !== "",
        yenidenBagla: d.neden === "auth_removed",
      });
    }
    if (is.kalanMs() < 30_000) break;
    await bekle(5_000);
  }
  if (Date.now() - adim.yuklendi! > EN_COK_ISLEME_MS) {
    return {
      tur: "belirsiz",
      mesaj: "Video TikTok'a gönderildi ama TikTok sonucu bildirmedi. TikTok uygulamasında gelen kutuna ve profiline bak: video paylaşıldıysa 'Yayınlandı' de, hiç yoksa yeniden dene.",
    };
  }
  return { tur: "bekle", saniye: 60, asama: "TikTok videoyu işliyor" };
}

export const tiktokYayin: YayinModulu = {
  yayinla,

  async kontrolEt({ jeton, hedef, hesap }) {
    const adim = hedef.adim as Adim;
    let gonderi = /^\d+$/.test(hedef.hariciKimlik ?? "") ? hedef.hariciKimlik : null;
    if (!gonderi && adim.yayinKimligi) {
      const d = await durumSor(jeton, adim.yayinKimligi);
      if (d.durum === "FAILED") return { durum: "reddedildi", uyari: BASARISIZ[d.neden] ?? "TikTok paylaşımı tamamlayamadı." };
      if (d.durum !== "PUBLISH_COMPLETE") return { durum: "bekliyor" };
      gonderi = d.gonderi;
    }
    if (!gonderi || !hesap.kapsamlar.includes("video.list")) return { durum: "yayinda", hariciKimlik: gonderi };
    const y = await istek(`${API}/video/query/`, {
      sorgu: { fields: "id,share_url,view_count,like_count,comment_count,share_count" },
      basliklar: yetki(jeton),
      json: { filters: { video_ids: [gonderi] } },
    });
    const v = dizi(veriAl(y, "istatistikleri verirken").videos)[0];
    if (!v) return { durum: "yayinda", hariciKimlik: gonderi };
    return {
      durum: "yayinda",
      hariciKimlik: gonderi,
      baglanti: yazi(v.share_url),
      istatistik: {
        izlenme: sayi(v.view_count),
        begeni: sayi(v.like_count),
        yorum: sayi(v.comment_count),
        paylasma: sayi(v.share_count),
      },
    };
  },

  async hesapBilgisi({ jeton, hesap }) {
    const h = await hesabimiGetir(jeton);
    if (h.kimlik !== hesap.hariciKimlik) {
      throw new PlatformHatasi("Bu bağlantı artık başka bir TikTok hesabına ait. Hesabı yeniden bağla.", { kod: "hesap_degisti", yenidenBagla: true });
    }
    return { ad: h.ad, kullaniciAdi: hesap.kullaniciAdi, resimUrl: h.resimUrl };
  },
};
