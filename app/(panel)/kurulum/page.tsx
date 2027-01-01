import { Check, CircleAlert, CircleDashed } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DisBag, Yazi } from "@/bilesenler/adimlar";
import { DugmeBag } from "@/bilesenler/dugme";
import { Bolum, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { ayarOku } from "@/lib/ayarlar";
import { panelAdresi } from "@/lib/adres";
import { hesaplariGetir } from "@/lib/hesaplar";
import { claudeBaglantilari } from "@/lib/mcp/jetonlar";
import { depoBagli, sistemDegiskenleriAcik } from "@/lib/ortam";
import { uygulamaDurumlari, type UygulamaDurumu } from "@/lib/uygulamalar";
import { VERCEL } from "@/lib/vercel-baglari";
import { depoyuKontrolEt } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { okunakliZaman } from "@/lib/zaman";

export const metadata: Metadata = { title: "Kurulum" };

type Kalem = { ad: string; hal: "tamam" | "eksik" | "bos"; metin: React.ReactNode; href?: string; disari?: boolean; dugme?: string };

/** Panelin çalışması için gereken her şeyin durumu. Eksik olanın yanında ne yapılacağı yazar. */
export default async function KurulumSayfasi() {
  await yoneticiGerekli();
  const [adres, sonTur, dilim, uygulamalar, hesaplar, claude, depoSorunu] = await Promise.all([
    panelAdresi(),
    ayarOku("sonTur"),
    ayarOku("saatDilimi"),
    uygulamaDurumlari(),
    hesaplariGetir(),
    claudeBaglantilari(),
    depoyuKontrolEt({ hizli: true }),
  ]);
  const simdi = new Date();
  const turTaze = sonTur !== null && simdi.getTime() - new Date(sonTur).getTime() < 36 * 3_600_000;
  const sayi = (...p: string[]) => hesaplar.filter((h) => p.includes(h.platform)).length;
  const hesapSayisi = (n: number) => (n > 0 ? `${n} hesap ekli.` : "Henüz hesap eklenmedi.");

  const temel: Kalem[] = [
    { ad: "Veritabanı", hal: "tamam", metin: "Bağlı." },
    depoBagli()
      ? depoSorunu
        ? { ad: "Video deposu", hal: "eksik", metin: depoSorunu, href: VERCEL.depo, disari: true, dugme: "Storage sayfasını aç" }
        : { ad: "Video deposu", hal: "tamam", metin: "Bağlı ve çalışıyor." }
      : {
          ad: "Video deposu",
          hal: "eksik",
          metin: (
            <>
              Depo olmadan video yüklenemez. Vercel&apos;de <Yazi>Storage</Yazi> &gt; <Yazi>Create Database</Yazi> &gt; <Yazi>Blob</Yazi> yolunu izle; erişim <Yazi>Public</Yazi>, bölge{" "}
              <Yazi>Frankfurt</Yazi> olsun. Projeye bağlayınca <Yazi>Deployments</Yazi> sayfasında en üstteki kurulumun üç noktasından <Yazi>Redeploy</Yazi> de.
            </>
          ),
          href: VERCEL.depo,
          disari: true,
          dugme: "Storage sayfasını aç",
        },
    sistemDegiskenleriAcik()
      ? { ad: "Zamanlı yayın", hal: "tamam", metin: "Saati gelen paylaşım, sen panelde olmasan da yayınlanır." }
      : !adres.startsWith("https://")
        ? { ad: "Zamanlı yayın", hal: "bos", metin: "Panel şu anda kendi bilgisayarında açık; zamanlama canlı adreste çalışır." }
        : {
            ad: "Zamanlı yayın",
            hal: "eksik",
            metin: (
              <>
                Vercel&apos;de <Yazi>Settings</Yazi> &gt; <Yazi>Environment Variables</Yazi> sayfasında <Yazi>Enable access to System Environment Variables</Yazi> kutusunu işaretle (bazı hesaplarda
                adı <Yazi>Automatically expose System Environment Variables</Yazi>), sonra <Yazi>Deployments</Yazi> sayfasında en üstteki kurulumun üç noktasından <Yazi>Redeploy</Yazi> de.
              </>
            ),
            href: VERCEL.degiskenler,
            disari: true,
            dugme: "Ayarı aç",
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
    okunamayan(uygulamalar.youtube, "YouTube") ?? {
      ad: "YouTube",
      hal: uygulamalar.youtube.kurulu ? "tamam" : "bos",
      metin: uygulamalar.youtube.kurulu ? hesapSayisi(sayi("youtube")) : "Kurulum yapılınca kanallarına kendiliğinden yükler.",
      href: "/kurulum/youtube",
      dugme: uygulamalar.youtube.kurulu ? "Adımları aç" : "Kurulumu başlat",
    },
    okunamayan(uygulamalar.meta, "Instagram ve Facebook") ??
      (uygulamalar.meta.jetonVar && uygulamalar.meta.jetonEksik.length > 0
        ? {
            ad: "Instagram ve Facebook",
            hal: "eksik",
            metin: (
              <>
                Jetonda şu izinler yok: <b className="break-words">{uygulamalar.meta.jetonEksik.join(", ")}</b>. Hepsini işaretleyip yeni bir jeton üret.
              </>
            ),
            href: "/kurulum/meta#jeton",
            dugme: "Jetonu değiştir",
          }
        : {
            ad: "Instagram ve Facebook",
            hal: uygulamalar.meta.jetonVar ? "tamam" : uygulamalar.meta.kurulu ? "eksik" : "bos",
            metin: uygulamalar.meta.jetonVar ? hesapSayisi(sayi("instagram", "facebook")) : uygulamalar.meta.kurulu ? "Uygulama kayıtlı, jeton eksik." : "Tek kurulum ikisini birden kapsar.",
            href: uygulamalar.meta.kurulu && !uygulamalar.meta.jetonVar ? "/kurulum/meta#jeton" : "/kurulum/meta",
            dugme: uygulamalar.meta.jetonVar ? "Adımları aç" : uygulamalar.meta.kurulu ? "Jetonu yapıştır" : "Kurulumu başlat",
          }),
    okunamayan(uygulamalar.tiktok, "TikTok") ?? {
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
      {Object.values(uygulamalar).some((u) => u.okunamiyor) && (
        <div className="mb-6">
          <Uyari ton="uyari" baslik="GIZLI_ANAHTAR değişmiş">
            <p>Hesaplarının izinleri bu anahtarla şifreli durduğu için açılamıyor; düzelene kadar yayın yapılamaz.</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <b>Eski anahtar duruyorsa:</b> Vercel&apos;de{" "}
                <a href={VERCEL.degiskenler} target="_blank" rel="noreferrer" className="bag">
                  Environment Variables
                </a>{" "}
                sayfasında eski değeri geri yaz ve <Yazi>Redeploy</Yazi> de. Her şey kendiliğinden düzelir.
              </li>
              <li>
                <b>Durmuyorsa:</b> aşağıda eksik görünen her satırda gizli anahtarı yeniden yapıştır, sonra hesapları yeniden bağla.
              </li>
            </ul>
          </Uyari>
        </div>
      )}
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

function okunamayan(u: UygulamaDurumu, ad: string): Kalem | null {
  if (!u.okunamiyor) return null;
  const yalnizJeton = u.platform === "meta" && u.kurulu;
  return {
    ad,
    hal: "eksik",
    metin: yalnizJeton ? "Kayıtlı jeton açılamıyor." : "Kayıtlı gizli anahtar açılamıyor.",
    href: `/kurulum/${u.platform}#${yalnizJeton ? "jeton" : "bilgiler"}`,
    dugme: "Yeniden yapıştır",
  };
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
              <div className="self-center">
                {k.disari ? (
                  <DisBag href={k.href} tur="ana">
                    {k.dugme}
                  </DisBag>
                ) : (
                  <DugmeBag href={k.href} tur={k.hal === "eksik" ? "ana" : "cerceve"} kucuk>
                    {k.dugme}
                  </DugmeBag>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
