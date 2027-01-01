"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Dugme } from "./dugme";
import { Kopyala } from "./kopyala";

const HARFLER = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** 48 karakter, karışabilen harfler (0/O, 1/l) olmadan. Tarayıcıda üretilir, hiçbir yere gönderilmez. */
function rastgele(): string {
  const cikti: string[] = [];
  while (cikti.length < 48) for (const b of crypto.getRandomValues(new Uint8Array(64))) if (b < HARFLER.length * 4 && cikti.length < 48) cikti.push(HARFLER[b % HARFLER.length]!);
  return cikti.join("");
}

export function AnahtarUret() {
  const [anahtar, setAnahtar] = useState<string | null>(null);
  if (!anahtar)
    return (
      <Dugme tur="yumusak" kucuk className="mt-2.5" onClick={() => setAnahtar(rastgele())}>
        <KeyRound aria-hidden className="size-[18px]" />
        Benim için üret
      </Dugme>
    );
  return (
    <div role="status" className="belir mt-2.5 rounded-alan border border-cizgi bg-yuzey-2 p-3">
      <p className="font-mono text-kucuk font-semibold break-all">{anahtar}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Kopyala metin={anahtar} ad="Anahtarı kopyala" tur="ana" />
        <p className="text-kucuk text-ikincil">Bir yere de kaydet.</p>
      </div>
    </div>
  );
}
