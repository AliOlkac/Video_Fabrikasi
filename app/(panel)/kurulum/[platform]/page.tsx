import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CapayaGit } from "@/bilesenler/capaya-git";
import { dugmeSinifi, DugmeBag } from "@/bilesenler/dugme";
import { SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { panelAdresi } from "@/lib/adres";
import { ayarOku } from "@/lib/ayarlar";
import { UYGULAMA_ADI, uygulamaPlatformuMu } from "@/lib/platformlar/tipler";
import { uygulamaDurumlari } from "@/lib/uygulamalar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { MetaKurulumu } from "./meta";
import { TiktokKurulumu } from "./tiktok";
import { YoutubeKurulumu } from "./youtube";

export const metadata: Metadata = { title: "Kurulum" };

const ALT = {
  youtube: "Bir kez yapılır. Google'da bir uygulama kaydı açıp anahtarını buraya yapıştıracaksın. Sonra her kanalı iki dokunuşla eklersin.",
  meta: "Bir kez yapılır, bütün Instagram hesaplarını ve Facebook sayfalarını kapsar. Bilgisayardan yapman daha kolay.",
  tiktok: "Videoların TikTok gelen kutuna taslak olarak düşmesi için.",
};

/** GIZLI_ANAHTAR değişince gizli anahtarın yeniden yapıştırılması gerekir; her platformda bulunduğu yer başka. */
const YENIDEN = {
  youtube: "Google eski anahtarı bir daha göstermez. 6. adımdaki Clients sayfasında uygulamanı aç, Add secret ile yeni bir gizli anahtar üret ve onu yapıştır. Sonra kanallarını yeniden bağla.",
  meta: "5. adımdaki sayfada App secret'ı yeniden görüp yapıştır, sonra 8. adımda yeni bir jeton üret. Hesaplarını yeniden eklemen gerekmez.",
  tiktok: "Client secret TikTok'taki uygulama sayfanda duruyor; 6. adıma yeniden yapıştır. Sonra hesaplarını yeniden bağla.",
};

export default async function PlatformKurulumu({ params }: { params: Promise<{ platform: string }> }) {
  await yoneticiGerekli();
  const { platform } = await params;
  if (!uygulamaPlatformuMu(platform)) notFound();
  const [adres, durumlar, dilim] = await Promise.all([panelAdresi(), uygulamaDurumlari(), ayarOku("saatDilimi")]);
  const durum = durumlar[platform];
  const bitis = durum.jetonBitis?.toLocaleDateString("tr-TR", { timeZone: dilim, day: "numeric", month: "long", year: "numeric" }) ?? null;
  const hazir = platform === "meta" ? durum.jetonVar : durum.kurulu;

  return (
    <div className="max-w-[860px]">
      <SayfaBasligi geri={{ href: "/kurulum", ad: "Kurulum" }} baslik={`${UYGULAMA_ADI[platform]} kurulumu`} alt={ALT[platform]} />
      {!adres.startsWith("https://") && (
        <div className="mb-4">
          <Uyari ton="uyari" baslik="Panel şu anda kendi bilgisayarında açık">
            Aşağıdaki adresler buna göre yazıldı. Kurulumu panelin canlı adresinde yap, yoksa platformlar kabul etmez.
          </Uyari>
        </div>
      )}
      {durum.okunamiyor && (
        <div className="mb-4">
          <Uyari ton="uyari" baslik="Kayıtlı bilgiler açılamıyor">
            <p>
              GIZLI_ANAHTAR değişmiş. Eski değeri Vercel&apos;e geri yazarsan her şey kendiliğinden düzelir; bunu{" "}
              <Link href="/kurulum" className="bag">
                Kurulum sayfası
              </Link>{" "}
              anlatıyor.
            </p>
            <p className="mt-2">Eski değer yoksa: {YENIDEN[platform]}</p>
          </Uyari>
        </div>
      )}
      <p className="mb-5 max-w-[72ch] text-ikincil">Düğme adları İngilizce yazıldı. Sayfa sana Türkçe açılırsa aynı anlama geleni seç ya da kurulum bitene kadar o sitenin dilini İngilizce yap.</p>
      {hazir && !durum.okunamiyor && (
        <section className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-kart bg-yesil-zemin p-5 sm:px-7">
          <div>
            <h2 className="text-orta">Kurulum tamam</h2>
            <p>Yeni hesap eklemek için adımları baştan yapman gerekmez.</p>
          </div>
          {platform === "meta" ? (
            <DugmeBag href="/hesaplar/sec">Hesap seç</DugmeBag>
          ) : (
            <a href={`/baglan/${platform}`} className={dugmeSinifi()}>
              Hesap bağla
            </a>
          )}
        </section>
      )}
      {platform === "youtube" && <YoutubeKurulumu adres={adres} durum={durum} />}
      {platform === "tiktok" && <TiktokKurulumu adres={adres} durum={durum} />}
      {platform === "meta" && <MetaKurulumu adres={adres} durum={durum} bitis={bitis} />}
      <CapayaGit />
    </div>
  );
}
