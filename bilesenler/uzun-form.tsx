"use client";

import { useState, type ComponentProps } from "react";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { useKapanmaUyarisi } from "./kapanma-uyarisi";

/**
 * Birkaç ekran süren ayar formu. Bir şey değişince kaydet düğmesi ekranın altına
 * yapışır; nerede olursan ol görünür, yazdıkların kaydedilmeden unutulmaz.
 */
export function UzunForm({ children, bitince, ...p }: ComponentProps<typeof EylemFormu>) {
  const [degisti, setDegisti] = useState(false);
  useKapanmaUyarisi(degisti);
  return (
    <EylemFormu
      {...p}
      onInput={() => setDegisti(true)}
      bitince={(s) => {
        setDegisti(false);
        bitince?.(s);
      }}
    >
      {children}
      <div
        className={`mt-6 flex items-center gap-4 ${degisti ? "sticky bottom-[calc(80px+env(safe-area-inset-bottom))] z-30 rounded-kart border border-cizgi bg-yuzey p-2.5 shadow-[0_8px_30px_rgb(0_0_0/0.13)] sm:p-3.5 lg:bottom-5" : ""}`}
      >
        <GonderDugmesi bekleyen="Kaydediliyor">Kaydet</GonderDugmesi>
        {degisti && (
          <p role="status" className="text-kucuk text-ikincil">
            Kaydedilmemiş değişiklik var.
          </p>
        )}
      </div>
    </EylemFormu>
  );
}
