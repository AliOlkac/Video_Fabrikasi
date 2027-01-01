import type { Metadata } from "next";
import Link from "next/link";
import { DugmeBag } from "@/bilesenler/dugme";
import { FormDuzeni } from "@/bilesenler/form-duzeni";
import { BosDurum, Kapak, SayfaBasligi } from "@/bilesenler/parcalar";
import { VideoYukle } from "@/bilesenler/yukleme";
import { formBilgisi } from "@/lib/paylasim-formu";
import { paylasimGetir } from "@/lib/paylasimlar";
import { videoGetir, videolariGetir } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { sureMetni } from "@/lib/zaman";

export const metadata: Metadata = { title: "Yeni paylaşım" };

/** `kopya` ve `hesap`: platformun almadığı videonun düzeltilmişi seçiliyor; metinler eski paylaşımdan gelir. */
type Sorgu = Promise<{ video?: string; hesap?: string; kopya?: string }>;

export default async function YeniPaylasim({ searchParams }: { searchParams: Sorgu }) {
  await yoneticiGerekli();
  const { video: videoId, hesap, kopya: kopyaId } = await searchParams;
  const [video, kopya] = await Promise.all([videoId ? videoGetir(videoId) : null, kopyaId ? paylasimGetir(kopyaId) : null]);
  const geri = kopya ? { href: `/paylasimlar/${kopya.id}`, ad: kopya.ad } : { href: "/paylasimlar", ad: "Yayın akışı" };
  const ek = new URLSearchParams({ ...(hesap ? { hesap } : {}), ...(kopya ? { kopya: kopya.id } : {}) }).toString();

  if (video) {
    const bilgi = await formBilgisi({ video, hesapId: hesap, kopya: kopya ?? undefined });
    return (
      <>
        <SayfaBasligi geri={geri} baslik="Yeni paylaşım" alt={kopya ? "Metinler eski paylaşımdan geldi; istersen değiştir." : undefined} />
        <FormDuzeni bilgi={bilgi} degistir={`/paylasimlar/yeni${ek ? `?${ek}` : ""}`} />
      </>
    );
  }

  const { videolar } = await videolariGetir({ durumlar: ["hazir"], sinir: 48 });
  return (
    <>
      <SayfaBasligi
        geri={geri}
        baslik={kopya ? "Düzeltilmiş video hangisi?" : "Hangi video?"}
        alt={
          kopya
            ? "Yüklemediysen önce yükle; bitince listenin başında görünür. Yazdığın metinler yeni paylaşıma taşınır."
            : "Paylaşmak istediğin videoyu seç. Metinleri ve saati sonraki adımda yazacaksın."
        }
      >
        {kopya && <VideoYukle markaId={kopya.markaId ?? undefined} ek={ek} />}
      </SayfaBasligi>
      {videolar.length === 0 ? (
        <BosDurum baslik="Önce bir video ekle" eylem={!kopya && <DugmeBag href="/videolar">Videolara git</DugmeBag>}>
          Paylaşılacak hazır video yok. Bilgisayarından ya da telefonundan yükleyebilir, Claude&apos;dan eklemesini isteyebilirsin.
        </BosDurum>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {videolar.map((v) => (
            <li key={v.id}>
              <Link href={`/paylasimlar/yeni?video=${v.id}${ek ? `&${ek}` : ""}`} className="group block rounded-kart">
                <Kapak video={v} className="aspect-[9/16] w-full rounded-[14px] transition-transform group-hover:scale-[1.015]" />
                <span className="mt-2.5 line-clamp-2 font-bold break-words">{v.ad}</span>
                <span className="text-kucuk text-ikincil">{sureMetni(v.sureSn)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
