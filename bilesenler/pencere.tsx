"use client";

import { useId, useLayoutEffect, useRef, type ComponentProps } from "react";
import type { EylemSonucu } from "@/lib/eylem";
import { Dugme, type DugmeTuru } from "./dugme";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";

type Ozellik = {
  /** Pencereyi açan düğmenin yazısı */
  dugme: React.ReactNode;
  dugmeTuru?: DugmeTuru;
  dugmeKucuk?: boolean;
  dugmeSinif?: string;
  baslik: string;
  children?: React.ReactNode;
  eylem: (form: FormData) => Promise<EylemSonucu>;
  gizli?: Record<string, string | number>;
  onayYazisi: string;
  onayTuru?: DugmeTuru;
  vazgecYazisi?: string;
} & Pick<ComponentProps<"button">, "aria-label">;

/** Geri dönüşü olmayan ya da açıklama isteyen işler için küçük pencere. */
export function EylemPenceresi(p: Ozellik) {
  const ref = useRef<HTMLDialogElement>(null);
  const vazgec = useRef<HTMLButtonElement>(null);
  const baslikId = useId();

  useLayoutEffect(() => {
    const pencere = ref.current;
    return () => pencere?.close();
  }, []);

  function ac() {
    ref.current?.showModal();
    // Yazılacak bir şey yoksa Enter'a yanlışlıkla basmak işi yapmasın: odak "vazgeç"te başlar.
    if (!ref.current?.querySelector("textarea, select, input:not([type=hidden])")) vazgec.current?.focus();
  }

  return (
    <>
      <Dugme tur={p.dugmeTuru ?? "cerceve"} kucuk={p.dugmeKucuk} className={p.dugmeSinif} aria-label={p["aria-label"]} onClick={ac}>
        {p.dugme}
      </Dugme>
      <dialog
        ref={ref}
        aria-labelledby={baslikId}
        onClick={(e) => e.target === ref.current && ref.current?.close()}
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-buyuk border border-cizgi bg-yuzey p-0 text-metin backdrop:bg-[rgb(8_10_13/0.62)] open:belir"
      >
        <EylemFormu eylem={p.eylem} gizli={p.gizli} bitince={() => ref.current?.close()} className="p-6 sm:p-7">
          <h2 id={baslikId} className="text-bolum">
            {p.baslik}
          </h2>
          <div className="mt-2 text-ikincil">{p.children}</div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <GonderDugmesi tur={p.onayTuru ?? "ana"}>{p.onayYazisi}</GonderDugmesi>
            <Dugme ref={vazgec} tur="yumusak" onClick={() => ref.current?.close()}>
              {p.vazgecYazisi ?? "Vazgeç"}
            </Dugme>
          </div>
        </EylemFormu>
      </dialog>
    </>
  );
}
