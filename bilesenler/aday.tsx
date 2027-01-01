"use client";

import { useState } from "react";
import { PLATFORM_ADI, type Platform } from "@/lib/platformlar/tipler";
import { MarkaSecimi, type SecilecekMarka } from "./marka-secimi";
import { Hap, HesapResmi } from "./parcalar";

export type GorunenAday = {
  anahtar: string;
  platform: Platform;
  ad: string;
  kullaniciAdi: string | null;
  resimUrl: string | null;
  /** Panelde zaten var */
  ekli: boolean;
  /** Jetonda bu hesaba yayın izni yok; eklenemez */
  izinEksik: boolean;
  marka: string;
  /** Yeni marka açılacaksa önerilen ad */
  yeniMarkaAdi: string;
};

export function BuyukAday({ aday: a }: { aday: GorunenAday }) {
  return (
    <div className="flex items-center gap-4">
      <HesapResmi hesap={a} boyut={76} />
      <div className="min-w-0">
        <p className="text-bolum font-extrabold break-words">{a.ad}</p>
        <p className="text-ikincil">{[PLATFORM_ADI[a.platform], a.kullaniciAdi].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
  );
}

function AdayKimligi({ aday: a }: { aday: GorunenAday }) {
  return (
    <>
      <HesapResmi hesap={a} />
      <span className="min-w-0">
        <span className="block font-bold break-words">{a.ad}</span>
        <span className="block text-kucuk break-words text-ikincil">{[PLATFORM_ADI[a.platform], a.kullaniciAdi].filter(Boolean).join(" · ")}</span>
      </span>
    </>
  );
}

/** Listede işaretlenebilen hesap; işaretliyse markası da sorulur. */
export function AdaySatiri({ aday: a, markalar, secilebilir, secili }: { aday: GorunenAday; markalar: SecilecekMarka[]; secilebilir: boolean; secili: boolean }) {
  const [isaretli, setIsaretli] = useState(secili);
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {secilebilir ? (
          <label className="flex min-h-12 min-w-0 flex-1 basis-[280px] cursor-pointer items-center gap-4">
            <input type="checkbox" name="sec" value={a.anahtar} checked={isaretli} onChange={(e) => setIsaretli(e.target.checked)} className="size-[22px] shrink-0 accent-[var(--ana)]" />
            <AdayKimligi aday={a} />
          </label>
        ) : (
          <div className="flex min-h-12 min-w-0 flex-1 basis-[280px] items-center gap-4">
            <AdayKimligi aday={a} />
          </div>
        )}
        {a.izinEksik ? <Hap ton="kirmizi">İzni eksik</Hap> : a.ekli && <Hap ton="yesil">Zaten ekli</Hap>}
        {isaretli && (
          <div className="w-full sm:w-[260px]">
            <MarkaSecimi id={`marka-${a.anahtar}`} markalar={markalar} varsayilan={a.marka} oneri={a.yeniMarkaAdi} ek={a.anahtar} etiket={`${a.ad} hesabının markası`} />
          </div>
        )}
      </div>
    </li>
  );
}
