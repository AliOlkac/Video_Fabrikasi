import { IsKurali } from "./hata";
import { PLATFORM_ADI, PLATFORMLAR, type Platform } from "./platformlar/tipler";

const ALANLAR: Record<Platform, string[]> = {
  youtube: ["youtube.com", "youtu.be"],
  tiktok: ["tiktok.com"],
  instagram: ["instagram.com", "instagr.am"],
  facebook: ["facebook.com", "fb.com", "fb.me"],
};

/** Adresin ilk parçası kullanıcı adı değil, sayfanın türüyse. */
const AD_DEGIL = /^(channel|watch|shorts|playlist|feed|results|t|tag|discover|p|reel|reels|stories|explore|profile\.php|groups|share|sharer|watch\/?|videos?|photo|events|marketplace)$/i;

function adres(girilen: string): URL | null {
  const aday = /^https?:\/\//i.test(girilen) ? girilen : /^[\w-]+(\.[\w-]+)+\//.test(girilen) ? `https://${girilen}` : null;
  if (!aday) return null;
  try {
    return new URL(aday);
  } catch {
    return null;
  }
}

function cozulmus(parca: string): string {
  try {
    return decodeURIComponent(parca);
  } catch {
    return parca;
  }
}

/**
 * Kullanıcı adı yazılması gereken yere çoğu zaman profilin bağlantısı yapıştırılır.
 * Bağlantıdan adı alır; düz yazılmış adı olduğu gibi, baştaki @ olmadan verir.
 */
export function hesapAdi(platform: Platform, girilen: string): string {
  const yazi = girilen.trim();
  const baglanti = adres(yazi);
  const ad = (baglanti ? baglantidanAd(platform, baglanti) : yazi).replace(/^@+/, "").replace(/\s+/g, " ").trim();
  if (!ad) throw new IsKurali("Hesabın kullanıcı adını yaz.");
  if (ad.length > 60) throw new IsKurali("Kullanıcı adı en fazla 60 karakter olabilir.");
  // YouTube kanalının ve Facebook sayfasının adında boşluk olabilir.
  if ((platform === "tiktok" || platform === "instagram") && /\s/.test(ad)) throw new IsKurali("Kullanıcı adında boşluk olmaz. Profilinde @ ile başlayan adı yaz.");
  return ad;
}

function baglantidanAd(platform: Platform, u: URL): string {
  const yer = PLATFORMLAR.find((p) => ALANLAR[p].some((a) => u.hostname === a || u.hostname.endsWith(`.${a}`)));
  if (yer && yer !== platform) throw new IsKurali(`Bu bağlantı ${PLATFORM_ADI[yer]} hesabına ait. Üstte ${PLATFORM_ADI[yer]} seç ya da ${PLATFORM_ADI[platform]} kullanıcı adını yaz.`);
  const [ilk = "", ikinci = ""] = u.pathname.split("/").filter(Boolean).map(cozulmus);
  const yok = () => new IsKurali(platform === "facebook" ? "Bu bağlantıda sayfanın adı yok. Sayfanın adını yaz." : "Bu bağlantıda kullanıcı adı yok. Profilinde @ ile başlayan adı yaz.");
  if (!yer) throw new IsKurali(`Bu bir ${PLATFORM_ADI[platform]} bağlantısı değil. Kullanıcı adını yaz.`);
  if (platform === "tiktok") {
    if (!ilk.startsWith("@")) throw yok();
    return ilk;
  }
  // youtube.com/c/ad, youtube.com/user/ad ve facebook.com/people/Ad-Soyad/100…
  if (platform === "youtube" && /^(c|user)$/i.test(ilk) && ikinci) return ikinci;
  if (platform === "facebook" && /^(people|pages|p)$/i.test(ilk) && ikinci) return ikinci.replace(/-\d{6,}$/, "").replaceAll("-", " ");
  if (!ilk || AD_DEGIL.test(ilk) || u.hostname === "youtu.be" || u.hostname === "fb.me") throw yok();
  return ilk;
}
