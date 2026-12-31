"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { dugmeSinifi, type DugmeTuru } from "./dugme";

/** Metni panoya alır; tarayıcı izin vermezse metni seçili gösterir. */
export function Kopyala({ metin, ad = "Kopyala", tur = "cerceve", kucuk = true, className }: { metin: string; ad?: string; tur?: DugmeTuru; kucuk?: boolean; className?: string }) {
  const [durum, setDurum] = useState<"bos" | "tamam" | "elle">("bos");
  useEffect(() => {
    if (durum !== "tamam") return;
    const z = setTimeout(() => setDurum("bos"), 2500);
    return () => clearTimeout(z);
  }, [durum]);
  return (
    <>
      <button
        type="button"
        className={dugmeSinifi(tur, kucuk, className)}
        onClick={() =>
          navigator.clipboard
            ? navigator.clipboard.writeText(metin).then(
                () => setDurum("tamam"),
                () => setDurum("elle"),
              )
            : setDurum("elle")
        }
      >
        {durum === "tamam" ? <Check aria-hidden className="size-[18px]" strokeWidth={3} /> : <Copy aria-hidden className="size-[18px]" />}
        <span aria-live="polite">{durum === "tamam" ? "Kopyalandı" : ad}</span>
      </button>
      {durum === "elle" && <textarea readOnly value={metin} autoFocus onFocus={(e) => e.currentTarget.select()} aria-label="Kopyalanacak metin" className="alan mt-3" />}
    </>
  );
}
