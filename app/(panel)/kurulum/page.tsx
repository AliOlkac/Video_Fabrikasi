import { Check, CircleAlert, CircleDashed } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Yazi } from "@/bilesenler/adimlar";
import { DugmeBag } from "@/bilesenler/dugme";
import { Bolum, SayfaBasligi } from "@/bilesenler/parcalar";
import { ayarOku } from "@/lib/ayarlar";
import { panelAdresi } from "@/lib/adres";
import { hesaplariGetir } from "@/lib/hesaplar";
import { claudeBaglantilari } from "@/lib/mcp/jetonlar";
import { depoBagli, sistemDegiskenleriAcik, verceldeMi } from "@/lib/ortam";
import { uygulamaDurumlari } from "@/lib/uygulamalar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { okunakliZaman } from "@/lib/zaman";

export const metadata: Metadata = { title: "Kurulum" };

type Kalem = { ad: string; hal: "tamam" | "eksik" | "bos"; metin: React.ReactNode; href?: string; dugme?: string };

/** Panelin çalışması için gereken her şeyin durumu. Eksik olanın yanında ne yapılacağı yazar. */
export default async function KurulumSayfasi() {
  await yoneticiGerekli();
  const [adres, sonTur, dilim, uygulamalar, hesaplar, claude] = await Promise.all([
    panelAdresi(),
    ayarOku("sonTur"),
    ayarOku("saatDilimi"),
    uygulamaDurumlari(),
    hesaplariGetir(),
    claudeBaglantilari(),
  ]);
  const simdi = new Date();
  const turTaze = sonTur !== null && simdi.getTime() - new Date(sonTur).getTime() < 36 * 3_600_000;
  const sayi = (...p: string[]) => hesaplar.filter((h) => p.includes(h.platform)).length;
  const hesapSayisi = (n: number) => (n > 0 ? `${n} hesap ekli.` : "Henüz hesap eklenmedi.");

  const temel: Kalem[] = [
    { ad: "Veritabanı", hal: "tamam", metin: "Bağlı." },
    depoBagli()
      ? { ad: "Video deposu", hal: "tamam", metin: "Bağlı." }
      : {
          ad: "Video deposu",
          hal: "eksik",
          metin: (
            <>
              Vercel&apos;de projeni aç: <Yazi>Storage</Yazi> &gt; <Yazi>Create Database</Yazi> &gt; <Yazi>Blob</Yazi>. Erişim olarak <Yazi>Public</Yazi> seç, projeye bağla. Sonra{" "}
              <Yazi>Deployments</Yazi> sayfasında son kurulumun yanından <Yazi>Redeploy</Yazi> de. Depo olmadan video yüklenemez.
            </>
          ),
        },
    !verceldeMi()
      ? { ad: "Zamanlı yayın", hal: "bos", metin: "Panel Vercel dışında çalışıyor; zamanlama canlı adreste sınanmalı." }
      : sistemDegiskenleriAcik()
        ? { ad: "Zamanlı yayın", hal: "tamam", metin: "Saati gelen paylaşım, sen panelde olmasan da yayınlanır." }
        : {
            ad: "Zamanlı yayın",
            hal: "eksik",
            metin: (
              <>
                Vercel&apos;de <Yazi>Settings</Yazi> &gt; <Yazi>Environment Variables</Yazi> sayfasında <Yazi>Automatically expose System Environment Variables</Yazi> kutusunu işaretle, sonra{" "}
                <Yazi>Redeploy</Yazi> de.
              </>
            ),
          },
    {
      ad: "Günlük kontrol",
      hal: turTaze ? "tamam" : "bos",
      metin: sonTur ? `Son kontrol: ${okunakliZaman(new Date(sonTur), dilim, simdi)}. Hesap izinlerini ve yarım kalan yayınları denetler.` : "Paneli ilk kez kullandıktan sonra çalışır.",
    },
    { ad: "Panel adresi", hal: adres.startsWith("https://") ? "tamam" : "bos", metin: <span className="font-mono text-kucuk break-all">{adres}</span>, href: "/ayarlar#panel", dugme: "Değiştir" },
  ];

  const baglantilar: Kalem[] = [
    {
      ad: "Claude",
      hal: claude.length > 0 ? "tamam" : "eksik",
      metin: claude.length > 0 ? "Bağlı. Panele video ekleyebilir, paylaşım hazırlayabilir." : "Henüz bağlanmadı.",
      href: "/claude",
      dugme: claude.length > 0 ? "Bağlantıları gör" : "Claude'u bağla",
    },
    {
      ad: "YouTube",
      hal: uygulamalar.youtube.kurulu ? "tamam" : "bos",
      metin: uygulamalar.youtube.kurulu ? hesapSayisi(sayi("youtube")) : "Kurulum yapılınca kanallarına kendiliğinden yükler.",
      href: "/kurulum/youtube",
      dugme: uygulamalar.youtube.kurulu ? "Adımları aç" : "Kurulumu başlat",
    },
    {
      ad: "Instagram ve Facebook",
      hal: uygulamalar.meta.jetonVar ? "tamam" : uygulamalar.meta.kurulu ? "eksik" : "bos",
      metin: uygulamalar.meta.jetonVar ? hesapSayisi(sayi("instagram", "facebook")) : uygulamalar.meta.kurulu ? "Uygulama kayıtlı, jeton eksik." : "Tek kurulum ikisini birden kapsar.",
      href: uygulamalar.meta.kurulu && !uygulamalar.meta.jetonVar ? "/kurulum/meta#jeton" : "/kurulum/meta",
      dugme: uygulamalar.meta.jetonVar ? "Adımları aç" : uygulamalar.meta.kurulu ? "Jetonu yapıştır" : "Kurulumu başlat",
    },
    {
      ad: "TikTok",
      hal: uygulamalar.tiktok.kurulu || sayi("tiktok") > 0 ? "tamam" : "bos",
      metin: sayi("tiktok") > 0 ? hesapSayisi(sayi("tiktok")) : "Kurulum istemez; hesabı kullanıcı adıyla ekle.",
      href: uygulamalar.tiktok.kurulu ? "/kurulum/tiktok" : "/hesaplar/elle?platform=tiktok",
      dugme: uygulamalar.tiktok.kurulu ? "Adımları aç" : "Hesap ekle",
    },
  ];

  return (
    <div className="max-w-[860px]">
      <SayfaBasligi baslik="Kurulum" alt="Panelin çalışan ve eksik kalan parçaları." />
      <Bolum className="" baslik="Bağlantılar">
        <Liste kalemler={baglantilar} />
        <p className="mt-3 text-kucuk text-ikincil">
          TikTok videolarının telefonuna taslak olarak düşmesini istersen{" "}
          <Link href="/kurulum/tiktok" className="bag">
            isteğe bağlı TikTok kurulumuna
          </Link>{" "}
          bak.
        </p>
      </Bolum>
      <Bolum baslik="Panelin kendisi">
        <Liste kalemler={temel} />
      </Bolum>
    </div>
  );
}

const HAL = {
  tamam: { Simge: Check, sinif: "bg-yesil-zemin text-yesil", okuma: "Tamam" },
  eksik: { Simge: CircleAlert, sinif: "bg-kehribar-zemin text-kehribar", okuma: "Eksik" },
  bos: { Simge: CircleDashed, sinif: "bg-yuzey-2 text-ikincil ring-1 ring-inset ring-cizgi", okuma: "Yapılmadı" },
};

function Liste({ kalemler }: { kalemler: Kalem[] }) {
  return (
    <ul className="kart satirlar">
      {kalemler.map((k) => {
        const { Simge, sinif, okuma } = HAL[k.hal];
        return (
          <li key={k.ad} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:px-5">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${sinif}`}>
              <Simge aria-hidden className="size-5" strokeWidth={2.6} />
              <span className="sr-only">{okuma}</span>
            </span>
            <div className="min-w-0 flex-1 basis-[240px]">
              <h3 className="font-bold tracking-normal">{k.ad}</h3>
              <div className="text-ikincil">{k.metin}</div>
            </div>
            {k.href && (
              <DugmeBag href={k.href} tur={k.hal === "eksik" ? "ana" : "cerceve"} kucuk className="self-center">
                {k.dugme}
              </DugmeBag>
            )}
          </li>
        );
      })}
    </ul>
  );
}
