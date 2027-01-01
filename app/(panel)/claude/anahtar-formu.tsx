"use client";

import { useState } from "react";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Kopyala } from "@/bilesenler/kopyala";
import { Etiket } from "@/bilesenler/parcalar";
import { yeniAnahtar } from "./eylemler";

/** Anahtar yalnızca üretildiği anda görünür; sayfadan çıkınca bir daha gösterilemez. */
export function AnahtarFormu({ adres }: { adres: string }) {
  const [anahtar, setAnahtar] = useState<string | null>(null);
  return (
    <>
      <EylemFormu eylem={yeniAnahtar} bitince={(s) => setAnahtar((s.veri as { anahtar: string }).anahtar)}>
        <Etiket id="anahtar-ad" yardim="Hangi anahtarın nerede kullanıldığını sonra böyle ayırt edersin.">
          Nerede kullanacaksın?
        </Etiket>
        <div className="flex flex-wrap gap-2.5">
          <input id="anahtar-ad" name="ad" required maxLength={60} placeholder="Evdeki bilgisayar" aria-describedby="anahtar-ad-yardim" className="alan flex-1 basis-[240px]" />
          <GonderDugmesi tur="cerceve" bekleyen="Üretiliyor">
            Anahtar üret
          </GonderDugmesi>
        </div>
      </EylemFormu>
      {anahtar && (
        <div role="status" className="belir mt-5 rounded-alan bg-yesil-zemin p-4">
          <p className="font-bold">Anahtarın hazır. Şimdi kopyala, bir daha gösterilmez.</p>
          <p className="mt-2 font-mono text-kucuk break-all">{anahtar}</p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Kopyala metin={anahtar} ad="Anahtarı kopyala" />
            <Kopyala metin={`claude mcp add --scope user --transport http video-fabrikasi ${adres} --header "Authorization: Bearer ${anahtar}"`} ad="Claude Code komutunu kopyala" />
          </div>
        </div>
      )}
    </>
  );
}
