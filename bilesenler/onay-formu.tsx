"use client";

import { useEffect, useState } from "react";
import { onayla } from "@/app/(panel)/paylasimlar/eylemler";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";

/** Son onayın anı: bir paylaşım onaylanınca yerine sıradaki kart gelir. */
let sonOnay = 0;
const YENI_KART_MS = 4000;
const BEKLEME_MS = 1200;

/**
 * Sarı kartın onay düğmesi. Az önce başka bir paylaşım onaylandıysa düğme kısa bir
 * süre basılmaz: aynı yere ikinci dokunuş, yeni gelen kartı okunmadan onaylamasın.
 */
export function OnayFormu({ gizli, children }: { gizli: Record<string, string | number>; children: React.ReactNode }) {
  const [erken, setErken] = useState(() => sonOnay > 0 && Date.now() - sonOnay < YENI_KART_MS);
  useEffect(() => {
    if (!erken) return;
    const z = setTimeout(() => setErken(false), BEKLEME_MS);
    return () => clearTimeout(z);
  }, [erken]);
  return (
    <EylemFormu
      eylem={onayla}
      gizli={gizli}
      bitince={() => {
        sonOnay = Date.now();
      }}
      className="max-sm:w-full"
    >
      <GonderDugmesi tur="sariUstu" className="max-sm:w-full" bekleyen="Onaylanıyor" disabled={erken}>
        {children}
      </GonderDugmesi>
    </EylemFormu>
  );
}
