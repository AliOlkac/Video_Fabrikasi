"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { Dugme } from "@/bilesenler/dugme";
import { arizaNedeni } from "./ariza";

export default function Hata({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const yol = useRouter();
  const [neden, setNeden] = useState<string | null>(null);

  // Veritabanına ulaşılamıyorsa "yeniden dene" demek yetmez; nereye bakılacağı da yazılır.
  useEffect(() => {
    let acik = true;
    arizaNedeni().then(
      (s) => acik && !s.tamam && setNeden(s.mesaj),
      () => undefined,
    );
    return () => {
      acik = false;
    };
  }, []);

  return (
    <div role="alert" className="kart max-w-[640px] p-7">
      <h1 className="text-baslik">Bu sayfa açılamadı</h1>
      {neden && <p className="mt-2 font-semibold">{neden}</p>}
      <p className="mt-2 text-ikincil">Videoların ve planlı yayınların yerinde duruyor.{neden ? "" : " Çoğu zaman bir kez daha denemek yeter."}</p>
      <Dugme
        className="mt-6"
        onClick={() =>
          startTransition(() => {
            yol.refresh();
            reset();
          })
        }
      >
        <RotateCw aria-hidden className="size-5" />
        Yeniden dene
      </Dugme>
      {error.digest && (
        <details className="mt-6 text-kucuk text-ikincil">
          <summary className="font-semibold underline underline-offset-4">Teknik bilgi</summary>
          <p className="mt-2">Vercel kayıtlarında şu kodu ara: {error.digest}</p>
        </details>
      )}
    </div>
  );
}
