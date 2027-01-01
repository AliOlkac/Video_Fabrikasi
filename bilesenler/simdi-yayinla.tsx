import { Zap } from "lucide-react";
import { onayla } from "@/app/(panel)/paylasimlar/eylemler";
import type { PaylasimTam } from "@/lib/paylasimlar";
import type { Platform } from "@/lib/platformlar/tipler";
import type { DugmeTuru } from "./dugme";
import { HesapAdi } from "./parcalar";
import { EylemPenceresi } from "./pencere";

export type YayinYeri = { id: string; hesap: { platform: Platform; ad: string; kullaniciAdi: string | null }; elle: boolean; metinsiz: boolean };

/** Hemen yayın geri alınamaz; hangi hesaplara gideceği ve boş kalan metin son kez gösterilir. */
export function SimdiOzeti({ yerler }: { yerler: YayinYeri[] }) {
  return (
    <>
      <p>Bu hesaplarda yayın hemen başlar ve geri alınamaz:</p>
      <ul className="mt-3 space-y-2">
        {yerler.map((y) => (
          <li key={y.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-metin">
            <HesapAdi hesap={y.hesap} />
            {y.metinsiz ? <span className="text-kucuk font-semibold text-kehribar">Açıklaması boş</span> : y.elle && <span className="text-kucuk text-ikincil">Sen paylaşacaksın</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Onay kartının dışındaki bütün "şimdi yayınla" düğmeleri önce sorar. */
export function SimdiYayinla({ paylasim: p, ad, tur }: { paylasim: PaylasimTam; ad: string; tur?: DugmeTuru }) {
  return (
    <EylemPenceresi
      dugme={
        <>
          <Zap aria-hidden className="size-[18px]" />
          {ad}
        </>
      }
      dugmeTuru={tur}
      dugmeSinif="max-sm:w-full"
      baslik="Şimdi yayınlansın mı?"
      eylem={onayla}
      gizli={{ id: p.id, surum: p.surum, simdi: 1 }}
      onayYazisi="Evet, şimdi yayınla"
    >
      <SimdiOzeti
        yerler={p.hedefler
          .filter((h) => h.durum === "bekliyor" || h.durum === "hata")
          .map((h) => ({ id: h.id, hesap: h.hesap, elle: h.hesap.baglantiTuru === "elle", metinsiz: !h.aciklama && h.etiketler.length === 0 }))}
      />
    </EylemPenceresi>
  );
}
