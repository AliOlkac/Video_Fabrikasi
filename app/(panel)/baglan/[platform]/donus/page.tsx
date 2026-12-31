import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BaglantiyiTamamla } from "@/bilesenler/baglantiyi-tamamla";
import { dugmeSinifi, DugmeBag } from "@/bilesenler/dugme";
import { HataKutusu } from "@/bilesenler/eylem-formu";
import { SayfaBasligi } from "@/bilesenler/parcalar";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { yoneticiGerekli } from "@/lib/yonetici";

export const metadata: Metadata = { title: "Hesap bağlanıyor" };

const VAZGECTI = new Set(["access_denied", "user_cancelled", "user_denied"]);

/** Google ve TikTok izin verildikten sonra buraya döner. */
export default async function DonusSayfasi(p: { params: Promise<{ platform: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await yoneticiGerekli();
  const [{ platform }, sorgu] = await Promise.all([p.params, p.searchParams]);
  if (platform !== "youtube" && platform !== "tiktok") notFound();
  const { code, state, error } = sorgu;
  const ad = PLATFORM_ADI[platform];
  const dugmeler = (
    <>
      <a href={`/baglan/${platform}`} className={dugmeSinifi()}>
        Yeniden dene
      </a>
      <DugmeBag href={`/kurulum/${platform}`} tur="cerceve">
        Kurulumu kontrol et
      </DugmeBag>
      <DugmeBag href="/hesaplar" tur="yumusak">
        Hesaplara dön
      </DugmeBag>
    </>
  );

  if (typeof code === "string" && typeof state === "string") {
    return (
      <>
        <SayfaBasligi baslik={`${ad} hesabın bağlanıyor`} />
        <BaglantiyiTamamla platform={platform} durum={state} kod={code}>
          {dugmeler}
        </BaglantiyiTamamla>
      </>
    );
  }

  const vazgecti = typeof error === "string" && VAZGECTI.has(error);
  // Adres satırından gelen metin olduğu gibi gösterilmez; yalnızca kod biçimindeyse yazılır.
  const kod = typeof error === "string" && error !== "panel" && /^[a-z_]{2,40}$/.test(error) ? error : null;
  return (
    <>
      <SayfaBasligi baslik="Hesap eklenmedi" />
      <HataKutusu
        mesaj={vazgecti ? "İzin ekranında vazgeçildi. İzin vermeden hesap eklenemez." : `${ad} izin adımını tamamlamadı.`}
        ayrintilar={vazgecti || !kod ? [] : [`${ad} şu hatayı bildirdi: ${kod}`]}
      />
      <div className="mt-5 flex flex-wrap gap-2.5">{dugmeler}</div>
    </>
  );
}
