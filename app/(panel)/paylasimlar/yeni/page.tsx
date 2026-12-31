import type { Metadata } from "next";
import Link from "next/link";
import { DugmeBag } from "@/bilesenler/dugme";
import { FormDuzeni } from "@/bilesenler/form-duzeni";
import { BosDurum, Kapak, SayfaBasligi } from "@/bilesenler/parcalar";
import { formBilgisi } from "@/lib/paylasim-formu";
import { videoGetir, videolariGetir } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { sureMetni } from "@/lib/zaman";

export const metadata: Metadata = { title: "Yeni paylaşım" };

export default async function YeniPaylasim({ searchParams }: { searchParams: Promise<{ video?: string; hesap?: string }> }) {
  await yoneticiGerekli();
  const { video: videoId, hesap } = await searchParams;
  const video = videoId ? await videoGetir(videoId) : null;

  if (video) {
    const bilgi = await formBilgisi({ video, hesapId: hesap });
    return (
      <>
        <SayfaBasligi geri={{ href: "/paylasimlar", ad: "Yayın akışı" }} baslik="Yeni paylaşım" />
        <FormDuzeni bilgi={bilgi} degistir="/paylasimlar/yeni" />
      </>
    );
  }

  const { videolar } = await videolariGetir({ durumlar: ["hazir"], sinir: 48 });
  return (
    <>
      <SayfaBasligi geri={{ href: "/paylasimlar", ad: "Yayın akışı" }} baslik="Hangi video?" alt="Paylaşmak istediğin videoyu seç. Metinleri ve saati sonraki adımda yazacaksın." />
      {videolar.length === 0 ? (
        <BosDurum baslik="Önce bir video ekle" eylem={<DugmeBag href="/videolar">Videolara git</DugmeBag>}>
          Paylaşılacak hazır video yok. Bilgisayarından ya da telefonundan yükleyebilir, Claude&apos;dan eklemesini isteyebilirsin.
        </BosDurum>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {videolar.map((v) => (
            <li key={v.id}>
              <Link href={`/paylasimlar/yeni?video=${v.id}`} className="group block rounded-kart">
                <Kapak video={v} className="aspect-[9/16] w-full rounded-[14px] transition-transform group-hover:scale-[1.015]" />
                <span className="mt-2.5 line-clamp-2 block font-bold">{v.ad}</span>
                <span className="text-kucuk text-ikincil">{sureMetni(v.sureSn)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
