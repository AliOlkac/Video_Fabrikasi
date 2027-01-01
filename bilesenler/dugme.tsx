import Link from "next/link";
import type { ComponentProps } from "react";

export type DugmeTuru = "ana" | "cerceve" | "yumusak" | "tehlike" | "sariUstu" | "sariUstuCerceve";

const TUR: Record<DugmeTuru, string> = {
  ana: "border-2 border-transparent bg-ana text-ana-metin hover:opacity-88",
  cerceve: "border-2 border-cizgi-koyu bg-yuzey text-metin hover:border-metin",
  yumusak: "border-2 border-cizgi bg-yuzey-2 text-metin hover:border-cizgi-koyu",
  tehlike: "border-2 border-kirmizi text-kirmizi bg-yuzey hover:bg-kirmizi-zemin",
  sariUstu: "border-2 border-transparent bg-murekkep text-beyaz hover:opacity-88",
  sariUstuCerceve: "border-2 border-murekkep text-murekkep hover:bg-murekkep/8",
};

export function dugmeSinifi(tur: DugmeTuru = "ana", kucuk = false, ek = ""): string {
  return `inline-flex items-center justify-center gap-2 rounded-alan text-center font-bold transition-[opacity,background-color,border-color,transform] duration-150 active:scale-[0.985] disabled:opacity-55 disabled:active:scale-100 [&_svg]:shrink-0 ${
    kucuk ? "min-h-11 px-4 py-2 text-kucuk" : "min-h-12 px-5 py-2.5"
  } ${TUR[tur]} ${ek}`;
}

type Ortak = { tur?: DugmeTuru; kucuk?: boolean };

export function Dugme({ tur, kucuk, className, type = "button", ...p }: ComponentProps<"button"> & Ortak) {
  return <button type={type} className={dugmeSinifi(tur, kucuk, className)} {...p} />;
}

export function DugmeBag({ tur, kucuk, className, ...p }: ComponentProps<typeof Link> & Ortak) {
  return <Link className={dugmeSinifi(tur, kucuk, className)} {...p} />;
}
