import { ArrowUpRight, Check } from "lucide-react";
import { dugmeSinifi, type DugmeTuru } from "./dugme";
import { Kopyala } from "./kopyala";

/** Kurulum rehberlerinin numaralı adımları */
export function AdimListesi({ children }: { children: React.ReactNode }) {
  return <ol className="space-y-4">{children}</ol>;
}

export function Adim({ no, id, baslik, tamam, children }: { no: number; id?: string; baslik: string; tamam?: boolean; children: React.ReactNode }) {
  return (
    <li id={id} className="kart p-5 data-hedef:border-metin sm:p-7">
      <h2 className="flex items-center gap-3.5 text-orta sm:text-bolum">
        <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full text-govde font-extrabold ${tamam ? "bg-yesil-zemin text-yesil" : "bg-ana text-ana-metin"}`}>
          {tamam ? <Check className="size-5" strokeWidth={3} /> : no}
        </span>
        <span className="min-w-0">
          <span className="sr-only">{no}. adım: </span>
          {baslik}
          {tamam && <span className="sr-only"> (tamamlandı)</span>}
        </span>
      </h2>
      <div className="mt-4 space-y-4 sm:pl-[54px]">{children}</div>
    </li>
  );
}

/** Karşı sitedeki düğmenin ekranda yazdığı ad */
export function Yazi({ children }: { children: string }) {
  return (
    <b lang="en" className="rounded-[7px] bg-yuzey-2 px-1.5 py-0.5 font-bold ring-1 ring-cizgi ring-inset [box-decoration-break:clone]">
      {children}
    </b>
  );
}

export function DisBag({ href, children, tur = "cerceve" }: { href: string; children: React.ReactNode; tur?: DugmeTuru }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={dugmeSinifi(tur, true)}>
      {children}
      <ArrowUpRight aria-hidden className="size-[18px]" />
      <span className="sr-only"> (yeni sekmede açılır)</span>
    </a>
  );
}

/** Karşı siteye yapıştırılacak değer */
export function KopyaSatiri({ ad, deger }: { ad: string; deger: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-alan border border-cizgi bg-yuzey-2 py-3 pr-3 pl-4">
      <div className="min-w-0 flex-1 basis-[240px]">
        <p lang="en" className="text-kucuk text-ikincil">
          {ad}
        </p>
        <p className="font-mono text-kucuk font-semibold break-all">{deger}</p>
      </div>
      <Kopyala metin={deger} />
    </div>
  );
}

export function KopyaListesi({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2">{children}</div>;
}

/** Yalnızca takılınca okunacak açıklama */
export function Acilir({ baslik, acik, children }: { baslik: string; acik?: boolean; children: React.ReactNode }) {
  return (
    <details open={acik} className="group rounded-alan border border-cizgi bg-yuzey-2">
      <summary className="flex min-h-12 items-center gap-3 px-4 py-2.5 font-bold">
        <span aria-hidden className="grid size-6 shrink-0 place-items-center text-orta leading-none transition-transform duration-150 group-open:rotate-45">
          +
        </span>
        {baslik}
      </summary>
      <div className="space-y-3 px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}
