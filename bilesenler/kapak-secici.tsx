"use client";

import { ImageUp, LoaderCircle } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { kapakKaydet } from "@/app/(panel)/videolar/eylemler";
import { useBildir } from "./bildirim";
import { Dugme, dugmeSinifi } from "./dugme";
import { gorunenKare, resmiHazirla } from "./kare";

/** Videodan bir kare seçip ya da resim yükleyip kapağı değiştirir. */
export function KapakSecici({ videoId, url, kapakVar }: { videoId: string; url: string; kapakVar: boolean }) {
  const pencere = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [acik, setAcik] = useState(false);
  const [sure, setSure] = useState(0);
  const [an, setAn] = useState(0);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState("");
  const bildir = useBildir();
  const id = useId();

  useLayoutEffect(() => {
    const p = pencere.current;
    return () => p?.close();
  }, []);

  async function kaydet(al: () => Promise<Blob>) {
    setBekliyor(true);
    setHata("");
    try {
      const form = new FormData();
      form.set("id", videoId);
      form.set("kapak", new File([await al()], "kapak.jpg", { type: "image/jpeg" }));
      const s = await kapakKaydet(form);
      if (!s.tamam) setHata(s.mesaj);
      else {
        bildir(s.mesaj);
        pencere.current?.close();
      }
    } catch {
      setHata("Bu kare alınamadı. Kapak olarak bir resim dosyası yükleyebilirsin.");
    }
    setBekliyor(false);
  }

  return (
    <>
      <Dugme
        tur="cerceve"
        kucuk
        onClick={() => {
          setAcik(true);
          pencere.current?.showModal();
        }}
      >
        <ImageUp aria-hidden className="size-[18px]" />
        {kapakVar ? "Kapağı değiştir" : "Kapak seç"}
      </Dugme>
      <dialog
        ref={pencere}
        aria-labelledby={`${id}-b`}
        onClose={() => setAcik(false)}
        onClick={(e) => e.target === pencere.current && pencere.current?.close()}
        className="m-auto w-[min(440px,calc(100vw-32px))] rounded-buyuk border border-cizgi bg-yuzey p-6 text-metin backdrop:bg-[rgb(8_10_13/0.62)] open:belir"
      >
        <h2 id={`${id}-b`} className="text-bolum">
          Kapak karesini seç
        </h2>
        <p className="mt-1 text-kucuk text-ikincil">Instagram&apos;da ve yatay YouTube videolarında görünür. YouTube Shorts kendi karesini kullanır.</p>
        {acik && (
          <>
            <video
              ref={video}
              src={`${url}#t=0.1`}
              crossOrigin="anonymous"
              preload="metadata"
              muted
              playsInline
              onLoadedMetadata={(e) => setSure(e.currentTarget.duration || 0)}
              onError={() => setHata("Video burada açılamadı. Kapak olarak bir resim dosyası yükleyebilirsin.")}
              className="mx-auto mt-4 max-h-[52vh] rounded-[14px] bg-murekkep"
            />
            <label htmlFor={`${id}-an`} className="mt-4 block font-semibold">
              Videoda gez
            </label>
            <input
              id={`${id}-an`}
              type="range"
              min={0}
              max={Math.max(0, sure - 0.05)}
              step={0.05}
              value={an}
              disabled={!sure}
              onChange={(e) => {
                const t = Number(e.target.value);
                setAn(t);
                if (video.current) video.current.currentTime = t;
              }}
              className="mt-1 h-11 w-full accent-[var(--ana)]"
            />
          </>
        )}
        {hata && (
          <p role="alert" className="mt-2 text-kucuk font-semibold text-kirmizi">
            {hata}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Dugme disabled={bekliyor || !sure} onClick={() => kaydet(() => gorunenKare(video.current!))}>
            {bekliyor && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
            Bu kareyi kapak yap
          </Dugme>
          <span className="inline-flex">
            <input
              id={`${id}-dosya`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="peer sr-only"
              onChange={(e) => {
                const d = e.target.files?.[0];
                e.target.value = "";
                if (d) void kaydet(() => resmiHazirla(d));
              }}
            />
            <label htmlFor={`${id}-dosya`} className={dugmeSinifi("yumusak", false, "peer-focus-visible:outline-3 peer-focus-visible:outline-[var(--odak)]")}>
              Resim yükle
            </label>
          </span>
          <Dugme tur="yumusak" onClick={() => pencere.current?.close()}>
            Vazgeç
          </Dugme>
        </div>
      </dialog>
    </>
  );
}
