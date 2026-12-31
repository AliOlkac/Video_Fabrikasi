"use client";

import { Download, ExternalLink, LoaderCircle, Share2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { paylastim } from "@/app/(panel)/paylasimlar/eylemler";
import { PLATFORM_ADI, PLATFORMDA, type Platform } from "@/lib/platformlar/tipler";
import { Dugme, dugmeSinifi } from "./dugme";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { Kopyala } from "./kopyala";

type Ozellik = {
  hedefId: string;
  platform: Platform;
  hesapAdi: string;
  /** TikTok taslağı telefona düştü: video zaten orada, yalnızca metin yapıştırılacak. */
  gelenKutusu: boolean;
  videoUrl: string | null;
  dosyaAdi: string;
  baslik: string;
  metin: string;
  yapayZeka: boolean;
};

const ACILIS: Record<Platform, string> = {
  youtube: "https://studio.youtube.com/",
  tiktok: "https://www.tiktok.com/upload",
  instagram: "https://www.instagram.com/",
  facebook: "https://www.facebook.com/reels/create",
};

/** Panelin kendisinin yayınlayamadığı hesaplarda işi üç dokunuşa indirir. */
export function EllePaylas(p: Ozellik) {
  const yer = PLATFORM_ADI[p.platform];
  let no = 1;
  return (
    <ol className="mt-4 space-y-5">
      {p.gelenKutusu ? (
        <Adim no={no++} baslik="TikTok'ta gelen kutunu aç">
          <p className="text-ikincil">Video taslak olarak orada. Bildirime dokununca düzenleme ekranı açılır.</p>
        </Adim>
      ) : (
        <Adim no={no++} baslik="Videoyu telefonuna al">
          {p.videoUrl ? <VideoyuAl url={p.videoUrl} dosyaAdi={p.dosyaAdi} yer={yer} /> : <p className="text-ikincil">Video dosyası depodan silinmiş.</p>}
        </Adim>
      )}
      <Adim no={no++} baslik="Metni kopyala">
        <div className="flex flex-wrap gap-2.5">
          {p.baslik && <Kopyala metin={p.baslik} ad="Başlığı kopyala" />}
          <Kopyala metin={p.metin} ad={p.baslik ? "Açıklamayı kopyala" : "Metni kopyala"} />
        </div>
      </Adim>
      <Adim no={no++} baslik={`${PLATFORMDA[p.platform]} paylaş`}>
        {p.yapayZeka && (
          <p className="mb-3 flex gap-2.5">
            <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0 text-mavi" />
            <span>
              Paylaşmadan önce <b>&quot;Yapay zekâ ile üretildi&quot;</b> seçeneğini aç.
            </span>
          </p>
        )}
        {!p.gelenKutusu && (
          <a href={ACILIS[p.platform]} target="_blank" rel="noreferrer" className={dugmeSinifi("cerceve", true)}>
            <ExternalLink aria-hidden className="size-[18px]" />
            {yer} uygulamasını aç
          </a>
        )}
        <EylemFormu eylem={paylastim} gizli={{ hedef: p.hedefId }} className="mt-4">
          <label htmlFor={`bag-${p.hedefId}`} className="mb-1.5 block text-kucuk font-semibold text-ikincil">
            Gönderinin bağlantısı (istersen)
          </label>
          <div className="flex flex-wrap gap-2.5">
            <input id={`bag-${p.hedefId}`} name="baglanti" type="url" inputMode="url" placeholder="https://" className="alan min-w-0 flex-1 basis-[220px]" />
            <GonderDugmesi>Paylaştım</GonderDugmesi>
          </div>
        </EylemFormu>
      </Adim>
    </ol>
  );
}

function Adim({ no, baslik, children }: { no: number; baslik: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[34px_minmax(0,1fr)] gap-x-3.5">
      <span aria-hidden className="grid size-[34px] place-items-center rounded-full bg-sari font-extrabold text-murekkep">
        {no}
      </span>
      <div>
        <p className="mb-2.5 pt-1 font-bold">{baslik}</p>
        {children}
      </div>
    </li>
  );
}

/**
 * Telefonlarda video doğrudan paylaş menüsüne verilir. Tarayıcı bunun için taze
 * bir dokunuş istediğinden önce dosya indirilir, sonra ikinci dokunuşta açılır.
 */
function VideoyuAl({ url, dosyaAdi, yer }: { url: string; dosyaAdi: string; yer: string }) {
  const [destek, setDestek] = useState(false);
  const [dosya, setDosya] = useState<File | null>(null);
  const [yuzde, setYuzde] = useState<number | null>(null);
  const [hata, setHata] = useState(false);

  useEffect(() => {
    const deneme = new File([new Uint8Array(1)], "a.mp4", { type: "video/mp4" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tarayıcının yeteneği ancak burada öğrenilir
    setDestek(matchMedia("(pointer: coarse)").matches && Boolean(navigator.canShare?.({ files: [deneme] })));
  }, []);

  async function hazirla() {
    setHata(false);
    setYuzde(0);
    try {
      const y = await fetch(url);
      if (!y.ok || !y.body) throw new Error();
      const toplam = Number(y.headers.get("content-length")) || 0;
      const parcalar: BlobPart[] = [];
      let gelen = 0;
      const okuyucu = y.body.getReader();
      for (;;) {
        const { done, value } = await okuyucu.read();
        if (done) break;
        parcalar.push(value);
        gelen += value.byteLength;
        if (toplam) setYuzde(Math.min(99, Math.round((gelen / toplam) * 100)));
      }
      setDosya(new File(parcalar, dosyaAdi, { type: "video/mp4" }));
    } catch {
      setHata(true);
    }
    setYuzde(null);
  }

  return (
    <div className="flex flex-wrap gap-2.5">
      {destek && !dosya && (
        <Dugme kucuk onClick={hazirla} disabled={yuzde !== null}>
          {yuzde === null ? <Share2 aria-hidden className="size-[18px]" /> : <LoaderCircle aria-hidden className="size-[18px] animate-spin" />}
          {yuzde === null ? `${yer} için hazırla` : `Hazırlanıyor %${yuzde}`}
        </Dugme>
      )}
      {dosya && (
        <Dugme kucuk onClick={() => void navigator.share({ files: [dosya] }).catch(() => {})}>
          <Share2 aria-hidden className="size-[18px]" />
          Paylaş menüsünü aç
        </Dugme>
      )}
      <a href={`${url}?download=1`} className={dugmeSinifi(destek ? "yumusak" : "cerceve", true)}>
        <Download aria-hidden className="size-[18px]" />
        Videoyu indir
      </a>
      {hata && (
        <p role="alert" className="w-full text-kucuk text-kirmizi">
          Hazırlanamadı. &quot;Videoyu indir&quot; ile devam edebilirsin.
        </p>
      )}
    </div>
  );
}
