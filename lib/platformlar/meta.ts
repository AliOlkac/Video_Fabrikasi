import { createHmac } from "node:crypto";
import { dosyaAkisi } from "../depo";
import { dizi, istek, nesne, PlatformHatasi, sayi, yazi, type Aday, type Uygulama, type YayinIsi } from "./ortak";
import type { Platform } from "./tipler";

/**
 * Instagram ve Facebook tek bir Meta uygulamasıyla ve tek bir jetonla çalışır.
 * Jeton Business ayarlarındaki "sistem kullanıcısı"ndan üretilir; panel onunla
 * ulaşılabilen bütün sayfaları ve hesapları kendisi bulur. Süreli bir jeton
 * verildiyse panel onu süresi dolmadan kendisi yeniler.
 */

const SURUM = "v27.0";
export const GRAF = `https://graph.facebook.com/${SURUM}`;
export const INSTAGRAM_YUKLEME = `https://rupload.facebook.com/ig-api-upload/${SURUM}`;
export const GRAF_VIDEO = `https://graph-video.facebook.com/${SURUM}`;

/** Yayın için şart olanlar ve istatistik için istenenler. */
export const META_IZINLERI = {
  ortak: ["business_management"],
  facebook: ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
  instagram: ["instagram_basic", "instagram_content_publish"],
  istatistik: ["instagram_manage_insights", "read_insights", "pages_manage_engagement"],
} as const;

/** Bu platformda yayın yapmak için jetonda bulunması gerekip de bulunmayan izinler */
export function yayinIzniEksik(platform: Platform, izinler: readonly string[]): string[] {
  const gerekli = platform === "instagram" || platform === "facebook" ? META_IZINLERI[platform] : [];
  return gerekli.filter((i) => !izinler.includes(i));
}

type MetaIstegi = {
  jeton: string;
  uygulama: Uygulama;
  yontem?: "GET" | "POST";
  sorgu?: Record<string, string | number | boolean | undefined>;
  form?: Record<string, string | number | boolean | undefined>;
  zamanAsimiMs?: number;
};

/** Jetonun bu uygulamadan geldiğini kanıtlayan imza; çalınan jeton tek başına işe yaramaz. */
export function kanit(jeton: string, sir: string): string {
  return createHmac("sha256", sir).update(jeton).digest("hex");
}

export async function graf(yol: string, neYaparken: string, s: MetaIstegi): Promise<Record<string, unknown>> {
  const kimlik = { access_token: s.jeton, appsecret_proof: kanit(s.jeton, s.uygulama.istemciSirri) };
  const y = await istek(yol.startsWith("https://") ? yol : `${GRAF}/${yol}`, {
    yontem: s.yontem ?? (s.form ? "POST" : "GET"),
    // Jeton adres satırında değil gövdede taşınır; GET isteğinde Meta başka yol sunmuyor.
    sorgu: s.form ? s.sorgu : { ...s.sorgu, ...kimlik },
    form: s.form ? { ...s.form, ...kimlik } : undefined,
    zamanAsimiMs: s.zamanAsimiMs,
  });
  const v = nesne(y.veri);
  if (y.durum >= 400 || v.error) throw metaHatasi(v, y.durum, neYaparken);
  return v;
}

const ALT_KODLAR: Record<number, { mesaj: string; gecici?: boolean }> = {
  2207001: { mesaj: "Instagram kendi tarafında bir sorun yaşıyor.", gecici: true },
  2207003: { mesaj: "Instagram videoyu zamanında indiremedi.", gecici: true },
  2207020: { mesaj: "Instagram'daki hazırlık süresi dolmuş; baştan başlanacak.", gecici: true },
  2207026: { mesaj: "Instagram video biçimini kabul etmedi. H.264 görüntü ve AAC sesle MP4 olarak dışa aktarıp yeniden yükle." },
  2207027: { mesaj: "Instagram videoyu henüz hazırlamadı.", gecici: true },
  2207032: { mesaj: "Instagram videoyu hazırlayamadı.", gecici: true },
  2207042: { mesaj: "Bu Instagram hesabı 24 saatlik paylaşım sınırına ulaştı. Yarın yeniden dene." },
  2207051: { mesaj: "Instagram bu paylaşımı istenmeyen içerik saydı ve durdurdu. Instagram uygulamasından hesabı kontrol et; art arda deneme." },
  2207052: { mesaj: "Instagram videoyu depodan indiremedi.", gecici: true },
  2207053: { mesaj: "Instagram videoyu yüklerken sorun yaşadı.", gecici: true },
  2207076: { mesaj: "Instagram videoyu yüklerken sorun yaşadı.", gecici: true },
  2207082: { mesaj: "Instagram videoyu yüklerken sorun yaşadı.", gecici: true },
  1363040: { mesaj: "Facebook Reels için video dikey (9:16) olmalı." },
  1363127: { mesaj: "Facebook Reels için video en az 540x960 olmalı." },
  1363128: { mesaj: "Facebook Reels için video 3-90 saniye olmalı." },
  1363129: { mesaj: "Facebook Reels için video en az 24 kare/saniye olmalı." },
};

export function altKodHatasi(altKod: number): PlatformHatasi | null {
  const a = ALT_KODLAR[altKod];
  return a ? new PlatformHatasi(a.mesaj, { kod: String(altKod), kalici: !a.gecici }) : null;
}

export function metaHatasi(v: Record<string, unknown>, durum: number, neYaparken: string): PlatformHatasi {
  const h = nesne(v.error);
  const kod = sayi(h.code) ?? 0;
  const alt = sayi(h.error_subcode) ?? 0;
  if (kod === 190 || kod === 102) {
    return new PlatformHatasi("Meta izni geçersiz olmuş. Kurulum ekranından yeni jeton yapıştır.", { kod: `meta_${kod}`, yenidenBagla: true });
  }
  const bilinen = altKodHatasi(alt);
  if (bilinen) return bilinen;
  if (kod === 368) {
    return new PlatformHatasi("Meta bu hesabın paylaşımını geçici olarak durdurmuş. Uygulamadan hesabı kontrol et; art arda deneme.", {
      kod: "meta_368",
      kalici: true,
    });
  }
  if ([4, 17, 32, 613, 80001, 80002].includes(kod)) {
    return new PlatformHatasi("Meta çok sık istek yapıldığını söylüyor; biraz sonra yeniden denenecek.", { kod: `meta_${kod}`, bekleSn: 900 });
  }
  const teknik = yazi(h.error_user_msg) ?? yazi(h.message);
  if (kod === 10 || (kod >= 200 && kod < 300)) {
    return new PlatformHatasi("Meta jetonunda bu iş için gereken izin yok. Kurulum sayfasındaki bütün izinleri işaretleyip yeni bir jeton üret ve yapıştır.", {
      kod: `meta_${kod}`,
      kalici: true,
      teknik,
    });
  }
  const gecici = durum >= 500 || h.is_transient === true || kod === 1 || kod === 2;
  return new PlatformHatasi(`Meta ${neYaparken} sorun çıkardı.`, { kod: alt ? `meta_${kod}_${alt}` : `meta_${kod}`, kalici: !gecici, teknik });
}

/** Videonun kalanını Meta'nın yükleme sunucusuna akıtır. Dosya belleğe alınmaz. */
export async function metayaAkit(is: YayinIsi, adres: string, bas: number, boyut: number, neYaparken: string): Promise<void> {
  const sure = Math.max(30_000, Math.min(is.kalanMs() - 15_000, 230_000));
  const y = await istek(adres, {
    yontem: "POST",
    basliklar: {
      authorization: `OAuth ${is.jeton}`,
      offset: String(bas),
      file_size: String(boyut),
      "content-type": "application/octet-stream",
    },
    akis: { govde: await dosyaAkisi(is.video.dosyaUrl!, bas, sure), boyut: boyut - bas },
    zamanAsimiMs: sure,
  });
  const v = nesne(y.veri);
  if (y.durum < 400 && v.success === true) return;
  if (v.error) throw metaHatasi(v, y.durum, neYaparken);
  throw new PlatformHatasi(`Meta ${neYaparken} sorun çıkardı.`, { kod: "aktarim", teknik: yazi(nesne(v.debug_info).message) ?? `HTTP ${y.durum}` });
}

/** Bütün sayfaları gezerek listenin tamamını getirir. */
async function hepsi(yol: string, alanlar: string, neYaparken: string, s: Pick<MetaIstegi, "jeton" | "uygulama">) {
  const sonuc: Record<string, unknown>[] = [];
  let sonraki: string | undefined;
  for (let i = 0; i < 20; i++) {
    const v = await graf(yol, neYaparken, { ...s, sorgu: { fields: alanlar, limit: 100, after: sonraki } });
    sonuc.push(...dizi(v.data));
    const sayfa = nesne(v.paging);
    sonraki = yazi(nesne(sayfa.cursors).after) ?? undefined;
    if (!sayfa.next || !sonraki) break;
  }
  return sonuc;
}

export type JetonBilgisi = { izinler: string[]; eksik: string[]; istatistikEksik: string[]; bitis: Date | null; hedefler: Map<string, string[]> };

/**
 * Süreli jetonu 60 gün daha geçerli bir jetonla değiştirir. Kısa ömürlü bir
 * kullanıcı jetonu yapıştırılmışsa onu da uzun ömürlüye çevirir.
 */
export async function metaJetonunuUzat(uygulama: Uygulama, jeton: string): Promise<string> {
  const y = await istek(`${GRAF}/oauth/access_token`, {
    sorgu: {
      grant_type: "fb_exchange_token",
      client_id: uygulama.istemciKimligi,
      client_secret: uygulama.istemciSirri,
      set_token_expires_in_60_days: true,
      fb_exchange_token: jeton,
    },
  });
  const v = nesne(y.veri);
  const yeni = yazi(v.access_token);
  if (y.durum >= 400 || !yeni) throw metaHatasi(v, y.durum, "jetonu yenilerken");
  return yeni;
}

export async function metaJetonunuDenetle(uygulama: Uygulama, jeton: string): Promise<JetonBilgisi> {
  if (jeton.startsWith("IG")) {
    throw new PlatformHatasi("Bu, eski Instagram girişine ait bir jeton. Business ayarlarındaki sistem kullanıcısından üretilen, EAA ile başlayan jetonu yapıştır.", {
      kod: "jeton_turu",
      kalici: true,
    });
  }
  const y = await istek(`${GRAF}/debug_token`, {
    sorgu: { input_token: jeton, access_token: `${uygulama.istemciKimligi}|${uygulama.istemciSirri}` },
  });
  const v = nesne(y.veri);
  if (y.durum >= 400 || v.error) {
    const h = nesne(v.error);
    if (sayi(h.code) === 190 || sayi(h.code) === 101) {
      throw new PlatformHatasi("Meta uygulama kimliği ya da uygulama gizli anahtarı yanlış. İkisini de uygulamanın Temel ayarlar sayfasından kopyala.", {
        kod: "uygulama",
        kalici: true,
      });
    }
    throw metaHatasi(v, y.durum, "jetonu kontrol ederken");
  }
  const d = nesne(v.data);
  if (d.is_valid !== true) {
    throw new PlatformHatasi("Meta bu jetonu geçerli saymıyor. Tamamını kopyaladığından emin ol ya da yenisini üret.", { kod: "jeton_gecersiz", kalici: true });
  }
  if (d.type === "PAGE" || d.type === "APP") {
    throw new PlatformHatasi("Bu jeton tek bir sayfaya ya da uygulamaya ait. Bütün hesapları görebilmesi için sistem kullanıcısından jeton üret.", {
      kod: "jeton_turu",
      kalici: true,
    });
  }
  if (String(d.app_id) !== uygulama.istemciKimligi) {
    throw new PlatformHatasi("Jeton başka bir Meta uygulaması için üretilmiş. Üretirken bu uygulamayı seç.", { kod: "baska_uygulama", kalici: true });
  }
  const izinler = Array.isArray(d.scopes) ? d.scopes.map(String) : [];
  const yok = (liste: readonly string[]) => liste.filter((i) => !izinler.includes(i));
  const bitis = sayi(d.expires_at);
  const hedefler = new Map<string, string[]>();
  for (const g of dizi(d.granular_scopes)) {
    const ad = yazi(g.scope);
    if (ad && Array.isArray(g.target_ids)) hedefler.set(ad, g.target_ids.map(String));
  }
  return {
    izinler,
    eksik: yok([...META_IZINLERI.ortak, ...META_IZINLERI.facebook, ...META_IZINLERI.instagram]),
    istatistikEksik: yok(META_IZINLERI.istatistik),
    bitis: bitis ? new Date(bitis * 1000) : null,
    hedefler,
  };
}

const SAYFA_YETKILERI = ["CREATE_CONTENT", "MANAGE", "PROFILE_PLUS_CREATE_CONTENT", "PROFILE_PLUS_MANAGE", "PROFILE_PLUS_FULL_CONTROL"];
const INSTAGRAM_ALANLARI = "id,username,name,profile_picture_url";

/** Jetonla ulaşılabilen Facebook sayfaları ve Instagram hesapları. */
export async function metaAdaylari(uygulama: Uygulama, jeton: string, bilgi: JetonBilgisi): Promise<Aday[]> {
  const s = { uygulama, jeton };
  const ortak = {
    erisimBitis: bilgi.bitis?.toISOString() ?? null,
    yenileme: null,
    yenilemeBitis: null,
    kapsamlar: bilgi.izinler,
  };
  const adaylar: Aday[] = [];
  const instagram = new Map<string, Record<string, unknown>>();

  if (bilgi.izinler.includes("pages_show_list")) {
    const sayfalar = await hepsi("me/accounts", `id,name,access_token,tasks,link,picture{url},instagram_business_account{${INSTAGRAM_ALANLARI}}`, "sayfaları listelerken", s);
    for (const sayfa of sayfalar) {
      const id = yazi(sayfa.id);
      const sayfaJetonu = yazi(sayfa.access_token);
      const yetkiler = Array.isArray(sayfa.tasks) ? sayfa.tasks.map(String) : [];
      const ig = nesne(sayfa.instagram_business_account);
      if (yazi(ig.id)) instagram.set(String(ig.id), ig);
      if (!id || !sayfaJetonu || !yetkiler.some((y) => SAYFA_YETKILERI.includes(y))) continue;
      adaylar.push({
        platform: "facebook",
        hariciKimlik: id,
        ad: yazi(sayfa.name) ?? "Facebook sayfası",
        kullaniciAdi: null,
        resimUrl: yazi(nesne(nesne(sayfa.picture).data).url),
        erisim: sayfaJetonu,
        ...ortak,
        bilgi: { baglanti: yazi(sayfa.link), instagram: yazi(ig.id) },
      });
    }
  }

  if (bilgi.izinler.includes("instagram_basic")) {
    // Sistem kullanıcısına atanan hesaplar. Uç nokta her uygulamada açık değil; kapalıysa diğer yollar yeter.
    try {
      for (const ig of await hepsi("me/assigned_instagram_accounts", INSTAGRAM_ALANLARI, "Instagram hesaplarını listelerken", s)) {
        if (yazi(ig.id)) instagram.set(String(ig.id), ig);
      }
    } catch (hata) {
      if (hata instanceof PlatformHatasi && hata.yenidenBagla) throw hata;
    }
    for (const id of bilgi.hedefler.get("instagram_basic") ?? []) {
      if (instagram.has(id)) continue;
      try {
        instagram.set(id, await graf(id, "Instagram hesabını okurken", { ...s, sorgu: { fields: INSTAGRAM_ALANLARI } }));
      } catch {
        // Bu kimlik bir Instagram hesabı olmayabilir; listeye eklenmez.
      }
    }
    for (const [id, ig] of instagram) {
      const kullanici = yazi(ig.username);
      adaylar.push({
        platform: "instagram",
        hariciKimlik: id,
        ad: yazi(ig.name) ?? (kullanici ? `@${kullanici}` : "Instagram hesabı"),
        kullaniciAdi: kullanici ? `@${kullanici}` : null,
        resimUrl: yazi(ig.profile_picture_url),
        erisim: jeton,
        ...ortak,
        bilgi: kullanici ? { baglanti: `https://www.instagram.com/${kullanici}/` } : {},
      });
    }
  }
  return adaylar;
}

/** Aynı metin mi? Platformlar boşlukları değiştirebildiği için boşluklar sayılmaz. */
export function ayniMetin(a: string, b: string): boolean {
  const duz = (s: string) => s.replace(/\s+/g, " ").trim();
  return duz(a) === duz(b);
}
