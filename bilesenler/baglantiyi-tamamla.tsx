"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { baglantiyiTamamla } from "@/app/(panel)/hesaplar/eylemler";
import { HataKutusu } from "./eylem-formu";

/** İzin ekranından gelen kodu bir kez gönderir, sonuca göre yönlendirir ya da hatayı gösterir. */
export function BaglantiyiTamamla({ platform, durum, kod, children }: { platform: string; durum: string; kod: string; children: React.ReactNode }) {
  const yol = useRouter();
  const basladi = useRef(false);
  const [hata, setHata] = useState<{ mesaj: string; ayrintilar: string[] } | null>(null);

  useEffect(() => {
    if (basladi.current) return;
    basladi.current = true;
    baglantiyiTamamla({ platform, durum, kod }).then(
      (s) => (s.tamam && s.git ? yol.replace(s.git) : setHata(s)),
      () => setHata({ mesaj: "Panele ulaşılamadı. İnternetini kontrol edip baştan dene.", ayrintilar: [] }),
    );
  }, [platform, durum, kod, yol]);

  if (hata) {
    return (
      <>
        <HataKutusu {...hata} />
        <div className="mt-5 flex flex-wrap gap-2.5">{children}</div>
      </>
    );
  }
  return (
    <p role="status" className="kart flex max-w-[640px] items-center gap-3.5 p-6 font-semibold">
      <LoaderCircle aria-hidden className="size-6 shrink-0 animate-spin" />
      Hesap bilgisi alınıyor. Birkaç saniye sürer.
    </p>
  );
}
