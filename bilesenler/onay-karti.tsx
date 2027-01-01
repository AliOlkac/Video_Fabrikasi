import { CalendarClock, ChevronDown, Pencil, TriangleAlert, Zap } from "lucide-react";
import Link from "next/link";
import { geriGonder } from "@/app/(panel)/paylasimlar/eylemler";
import { ayarOzeti } from "@/lib/hedef-ozeti";
import type { Denetim, PaylasimTam } from "@/lib/paylasimlar";
import { cumledeZaman, okunakliZamanda, sureMetni } from "@/lib/zaman";
import { dugmeSinifi } from "./dugme";
import { KayanMetin } from "./kayan-metin";
import { MetinOnizleme, MetinSutunu } from "./metin-onizleme";
import { OnayFormu } from "./onay-formu";
import { HesapAdi } from "./parcalar";
import { EylemPenceresi } from "./pencere";
import { VideoOynatici } from "./video-oynatici";

type Ozellik = {
  paylasim: PaylasimTam;
  denetim: Denetim;
  /** Aynı video aynı hesapta daha önce yayınlandıysa ya da sıradaysa (bkz. `oncekiYayinlar`) */
  onceki?: string[];
  dilim: string;
  simdi: Date;
  /** Paylaşımın kendi sayfası: başlık yukarıda yazar, metinler altta geniş durur. */
  sayfada?: boolean;
};

/** Yayın saatinin üstünden bu kadar geçtiyse onay düğmesi "şimdi yayınla"ya döner. */
const PAY_MS = 15 * 60_000;

/** Yöneticinin karar verdiği yer: video, metinler, saat ve üç düğme. Karar için bilinmesi gereken her şey düğmelerden önce görünür. */
export function OnayKarti({ paylasim: p, denetim, onceki = [], dilim, simdi, sayfada = false }: Ozellik) {
  const gecti = Boolean(p.zaman && p.zaman.getTime() < simdi.getTime() - PAY_MS);
  const hemen = !p.zaman || p.zaman <= simdi;
  const engel = denetim.hatalar.length > 0;
  const hepsiElle = p.hedefler.every((h) => h.hesap.baglantiTuru === "elle");
  const ytBaslik = p.hedefler.find((h) => h.platform === "youtube" && h.baslik && h.baslik !== p.ad)?.baslik;
  const neZaman = gecti
    ? `Saati geçti: ${cumledeZaman(p.zaman!, dilim, simdi)} için planlanmıştı`
    : `Onaylarsan ${hemen ? "hemen" : okunakliZamanda(p.zaman!, dilim, simdi)} ${hepsiElle ? "paylaşman için hazır olacak" : "yayınlanacak"}`;

  return (
    <article className="sari-zemin rounded-buyuk bg-sari text-murekkep">
      <div
        className={`grid grid-cols-[116px_minmax(0,1fr)] gap-x-4 gap-y-5 p-4 sm:grid-cols-[170px_minmax(0,1fr)] sm:grid-rows-[auto_1fr] sm:gap-x-[26px] sm:p-[26px] ${sayfada ? "" : "xl:grid-cols-[170px_minmax(312px,1fr)_minmax(0,390px)]"}`}
      >
        <div className="sm:row-span-2">
          <VideoOynatici url={p.video.dosyaUrl} kapak={p.video.kapakUrl} ad={p.video.ad} genislik={p.video.genislik} yukseklik={p.video.yukseklik} />
          {p.video.sureSn && <p className="mt-2 text-center text-kucuk font-semibold">{sureMetni(p.video.sureSn)}</p>}
        </div>
        <div className="min-w-0">
          {!sayfada ? (
            <h2 className="mb-3.5 text-[1.3125rem] leading-[1.18] tracking-[-0.018em] break-words sm:text-baslik">
              <Link href={`/paylasimlar/${p.id}`} className="underline-offset-4 hover:underline">
                {p.ad}
              </Link>
            </h2>
          ) : (
            <h2 className="sr-only">Onay</h2>
          )}
          {ytBaslik && (
            <p className="mb-3.5 break-words">
              <b>YouTube başlığı:</b> {ytBaslik}
            </p>
          )}
          <ul className="flex flex-wrap gap-x-5 gap-y-2.5">
            {p.hedefler.map((h) => (
              <li key={h.id} className="max-w-full min-w-0">
                <HesapAdi hesap={h.hesap} />
                {ayarOzeti(h)
                  .filter((a) => a.onemli)
                  .map((a) => (
                    <p key={a.metin} className="text-kucuk font-semibold">
                      {a.metin}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
          <p className="mt-3.5 flex gap-2.5 font-bold">
            {hemen && !gecti ? <Zap aria-hidden className="mt-0.5 size-5 shrink-0" /> : <CalendarClock aria-hidden className="mt-0.5 size-5 shrink-0" />}
            {neZaman}
          </p>
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
          {p.claudeNotu && (
            <p className="mb-5 max-w-[60ch] break-words">
              <b>Claude&apos;un notu:</b> {p.claudeNotu}
            </p>
          )}
          <Dikkat baslik="Onaylanabilmesi için düzelmesi gereken:" liste={denetim.hatalar} />
          <Dikkat baslik="Bu video daha önce kullanılmış:" liste={onceki} />
          <Dikkat baslik="Bilmen gereken:" liste={denetim.uyarilar} />

          <div className="flex flex-wrap items-start gap-2.5">
            {!engel && (
              <OnayFormu gizli={{ id: p.id, surum: p.surum, ...(hemen ? { simdi: 1 } : {}) }}>
                {hepsiElle ? "Onayla" : hemen ? "Onayla, şimdi yayınla" : `Onayla, ${okunakliZamanda(p.zaman!, dilim, simdi)} yayınla`}
              </OnayFormu>
            )}
            <Link href={`/paylasimlar/${p.id}/duzenle`} className={dugmeSinifi("sariUstuCerceve", false, "max-sm:flex-1")}>
              <Pencil aria-hidden className="size-[18px]" />
              {gecti ? "Saati değiştir" : "Düzenle"}
            </Link>
            <GeriGonder id={p.id} surum={p.surum} />
          </div>
        </div>

        {/* Geniş ekranda metin videonun yanında açık durur: karar vermeden önce okunacak şey odur. */}
        {!sayfada && (
          <div className="relative hidden min-h-[360px] xl:col-start-3 xl:row-span-2 xl:row-start-1 xl:block">
            <KayanMetin ad="Metinler ve etiketler">
              <MetinSutunu hedefler={p.hedefler} />
            </KayanMetin>
          </div>
        )}
      </div>

      <details open={sayfada} className={`group border-t-2 border-murekkep/12 ${sayfada ? "" : "xl:hidden"}`}>
        <summary className="flex min-h-[58px] items-center justify-between gap-3 px-5 font-bold sm:px-[26px]">
          Metinler ve etiketler
          <ChevronDown aria-hidden className="size-6 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-5 sm:px-[26px] sm:pb-[26px]">
          <MetinOnizleme hedefler={p.hedefler} />
        </div>
      </details>
    </article>
  );
}

function Dikkat({ baslik, liste }: { baslik: string; liste: string[] }) {
  if (!liste.length) return null;
  return (
    <div className="mb-5 flex gap-3 rounded-alan bg-beyaz/70 p-4">
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">{baslik}</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 break-words">
          {liste.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function GeriGonder({ id, surum }: { id: string; surum: number }) {
  return (
    <EylemPenceresi dugme="Geri gönder" dugmeTuru="sariUstuCerceve" dugmeSinif="max-sm:flex-1" baslik="Neyi değiştirsin?" eylem={geriGonder} gizli={{ id, surum }} onayYazisi="Geri gönder">
      <p>Notunu Claude okur, düzeltip yeniden onayına getirir. Claude&apos;a &quot;geri gönderdiklerime bak&quot; demen yeterli.</p>
      <textarea name="not" required maxLength={1000} aria-label="Düzeltme notun" placeholder="Örneğin: başlık daha kısa olsun, ilk cümlede golü anlat." className="alan mt-4 text-metin" />
    </EylemPenceresi>
  );
}
