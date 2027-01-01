"use server";

import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { IsKurali } from "@/lib/hata";
import { metaJetonuKaydet } from "@/lib/hesaplar";
import { uygulamaPlatformuMu, type UygulamaPlatformu } from "@/lib/platformlar/tipler";
import { uygulamaDurumlari, uygulamaKaydet } from "@/lib/uygulamalar";
import { izinleriSina } from "@/lib/yayin/supur";

/** Yanlış alandan kopyalanan değer, platforma gitmeden burada yakalanır. */
const BICIM: Record<UygulamaPlatformu, { kimlik: RegExp; kimlikHatasi: string; sir: RegExp; sirHatasi: string }> = {
  youtube: {
    kimlik: /^[\w-]+\.apps\.googleusercontent\.com$/,
    kimlikHatasi: 'Client ID ".apps.googleusercontent.com" ile bitmeli. Google\'daki Client ID alanını kopyala.',
    sir: /^[\w-]{20,80}$/,
    sirHatasi: 'Client secret eksik ya da yanlış görünüyor. Genelde "GOCSPX-" ile başlar.',
  },
  tiktok: {
    kimlik: /^[A-Za-z0-9]{8,64}$/,
    kimlikHatasi: "Client key yalnızca harf ve rakamdan oluşur. TikTok'taki Client key alanını kopyala.",
    sir: /^[A-Za-z0-9]{16,128}$/,
    sirHatasi: "Client secret eksik ya da yanlış görünüyor. TikTok'taki Client secret alanını kopyala.",
  },
  meta: {
    kimlik: /^\d{8,20}$/,
    kimlikHatasi: "App ID yalnızca rakamlardan oluşur. App settings > Basic sayfasındaki App ID alanını kopyala.",
    sir: /^[a-f0-9]{32}$/i,
    sirHatasi: "App secret 32 karakterdir. App settings > Basic sayfasında Show düğmesine basıp kopyala.",
  },
};

export async function uygulamayiKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const platform = alan(form, "platform");
    if (!uygulamaPlatformuMu(platform)) throw new IsKurali("Bu kurulum tanınmıyor.");
    const kimlik = alan(form, "kimlik").trim();
    const sir = alan(form, "sir").trim();
    const b = BICIM[platform];
    if (!b.kimlik.test(kimlik)) throw new IsKurali(b.kimlikHatasi);
    if (sir && !b.sir.test(sir)) throw new IsKurali(b.sirHatasi);
    // Gizli anahtar yalnızca aynı uygulama için boş bırakılabilir.
    const eski = (await uygulamaDurumlari())[platform];
    if (!sir && eski.istemciKimligi !== kimlik) throw new IsKurali("Uygulama değiştiği için gizli anahtarı da yapıştır.");
    const secenekler = platform === "tiktok" ? { pkce: form.has("pkce"), istatistik: form.has("istatistik"), dogrudan: form.has("dogrudan") } : {};
    const { uygulamaDegisti } = await uygulamaKaydet(platform, { istemciKimligi: kimlik, istemciSirri: sir || undefined, secenekler });
    const dusen = uygulamaDegisti ? await izinleriSina(platform) : 0;
    return dusen ? `Bilgiler kaydedildi. Başka bir uygulamaya geçtiğin için ${dusen} hesabı yeniden bağlaman gerekiyor.` : "Bilgiler kaydedildi.";
  });
}

export async function jetonuKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const { adaylar } = await metaJetonuKaydet(alan(form, "jeton"));
    return { mesaj: adaylar.length ? "Jeton çalışıyor. Şimdi hesaplarını seç." : "Jeton çalışıyor, ama hiçbir hesaba ulaşamıyor.", git: "/hesaplar/sec" };
  });
}
