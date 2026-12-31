"use client";

import { Download, Play, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { dugmeSinifi } from "./dugme";

type Ozellik = { url: string | null; kapak: string | null; ad: string; genislik?: number | null; yukseklik?: number | null };

/** Videonun kapağı. Dokununca video ekranı dolduran bir pencerede oynar. */
export function VideoOynatici({ url, kapak, ad, genislik, yukseklik }: Ozellik) {
  const pencere = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [acilamadi, setAcilamadi] = useState(false);
  useLayoutEffect(() => {
    const p = pencere.current;
    return () => p?.close();
  }, []);

  const [g, y] = genislik && yukseklik ? [genislik, yukseklik] : [9, 16];
  const oran = { aspectRatio: `${g} / ${y}` };
  if (!url) {
    return (
      <div style={oran} className="relative grid w-full place-items-center overflow-hidden rounded-[14px] bg-murekkep">
        {kapak && <img src={kapak} alt="" className="absolute inset-0 size-full object-cover opacity-45" />}
        <p className="relative p-3 text-center text-kucuk font-semibold text-beyaz">Video dosyası depoda değil</p>
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-label={`Oynat: ${ad}`}
        onClick={() => {
          pencere.current?.showModal();
          void video.current?.play().catch(() => {});
        }}
        style={oran}
        className="group relative block w-full overflow-hidden rounded-[14px] bg-murekkep"
      >
        {kapak ? (
          <img src={kapak} alt="" className="absolute inset-0 size-full object-contain" />
        ) : (
          // Kapak yoksa videonun yarım saniyesindeki kare gösterilir.
          <video src={`${url}#t=0.5`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden className="pointer-events-none absolute inset-0 size-full object-contain" />
        )}
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-[52px] place-items-center rounded-full bg-murekkep/72 text-beyaz ring-2 ring-beyaz/85 transition-transform group-hover:scale-108">
            <Play aria-hidden className="ml-1 size-6 fill-current" />
          </span>
        </span>
      </button>

      <dialog
        ref={pencere}
        aria-label={`Video: ${ad}`}
        onClose={() => video.current?.pause()}
        onClick={(e) => e.target === pencere.current && pencere.current?.close()}
        className="m-auto max-h-none max-w-none overflow-visible bg-transparent p-0 text-beyaz backdrop:bg-[rgb(8_10_13/0.86)] open:belir"
      >
        <button
          type="button"
          onClick={() => pencere.current?.close()}
          className="absolute -top-13 right-0 flex min-h-11 items-center gap-2 rounded-alan px-3 font-bold outline-beyaz hover:bg-beyaz/12"
        >
          <X aria-hidden className="size-5" />
          Kapat
        </button>
        <div style={{ ...oran, width: `min(94vw, ${g}px * 2, (100dvh - 132px) * ${g / y})` }} className="relative overflow-hidden rounded-[14px] bg-[#000]">
          <video
            ref={video}
            src={url}
            poster={kapak ?? undefined}
            preload="none"
            controls
            playsInline
            aria-label={ad}
            className="absolute inset-0 size-full object-contain"
            onError={() => setAcilamadi(true)}
          />
          {acilamadi && (
            <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 bg-murekkep p-6 text-center">
              <p className="font-semibold">Tarayıcın bu videoyu oynatamıyor. Dosyayı indirip izleyebilirsin.</p>
              <a href={`${url}?download=1`} className={dugmeSinifi("cerceve", true)}>
                <Download aria-hidden className="size-[18px]" />
                İndir
              </a>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
