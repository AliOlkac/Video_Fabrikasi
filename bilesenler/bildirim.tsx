"use client";

import { Check, TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

type Tur = "tamam" | "hata";
const Baglam = createContext<(metin: string, tur?: Tur) => void>(() => {});

/** İşlem başarılı olunca kısa bir bilgi gösterir. Hatanın yeri işlemin yapıldığı formdur; o form ekrandan gittiyse burada görünür. */
export function useBildir() {
  return useContext(Baglam);
}

export function BildirimSaglayici({ children }: { children: React.ReactNode }) {
  const [bildirim, setBildirim] = useState<{ metin: string; tur: Tur; no: number } | null>(null);
  const bildir = useCallback((metin: string, tur: Tur = "tamam") => setBildirim((b) => ({ metin, tur, no: (b?.no ?? 0) + 1 })), []);

  useEffect(() => {
    if (!bildirim) return;
    const z = setTimeout(() => setBildirim(null), bildirim.tur === "hata" ? 9000 : 5000);
    return () => clearTimeout(z);
  }, [bildirim]);

  return (
    <Baglam value={bildir}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(92px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 lg:bottom-8">
        {bildirim && (
          <p key={bildirim.no} className="belir flex items-center gap-3 rounded-alan bg-murekkep px-5 py-3.5 font-semibold text-beyaz shadow-[0_10px_34px_rgb(0_0_0/0.34)] ring-1 ring-beyaz/15">
            {bildirim.tur === "hata" ? <TriangleAlert aria-hidden className="size-5 shrink-0 text-sari" /> : <Check aria-hidden className="size-5 shrink-0 text-sari" strokeWidth={3} />}
            {bildirim.metin}
          </p>
        )}
      </div>
    </Baglam>
  );
}
