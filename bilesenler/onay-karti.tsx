import { CalendarClock, ChevronDown, Pencil, TriangleAlert, Zap } from "lucide-react";
import Link from "next/link";
import { geriGonder, onayla } from "@/app/(panel)/paylasimlar/eylemler";
import type { Denetim, PaylasimTam } from "@/lib/paylasimlar";
import { okunakliZaman, okunakliZamanda, sureMetni } from "@/lib/zaman";
import { dugmeSinifi } from "./dugme";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { MetinOnizleme, MetinSutunu } from "./metin-onizleme";
import { HesapAdi } from "./parcalar";
import { EylemPenceresi } from "./pencere";
import { VideoOynatici } from "./video-oynatici";

type Ozellik = { paylasim: PaylasimTam; denetim: Denetim; dilim: string; simdi: Date; /** Paylaşımın kendi sayfası: başlık yukarıda yazar, metinler altta geniş durur. */ sayfada?: boolean };

/** Yayın saatinin üstünden bu kadar geçtiyse onay düğmesi "şimdi yayınla"ya döner. */
const PAY_MS = 15 * 60_000;

/** Yöneticinin karar verdiği yer: video, metinler, saat ve üç düğme. */
export function OnayKarti({ paylasim: p, denetim, dilim, simdi, sayfada = false }: Ozellik) {
  const gecti = Boolean(p.zaman && p.zaman.getTime() < simdi.getTime() - PAY_MS);
  const hemen = !p.zaman || p.zaman <= simdi;
  const engel = denetim.hatalar.length > 0;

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
          <ul className="flex flex-wrap gap-x-5 gap-y-2.5">
            {p.hedefler.map((h) => (
              <li key={h.id} className="min-w-0">
                <HesapAdi hesap={h.hesap} />
              </li>
            ))}
          </ul>
          <p className="mt-3.5 flex gap-2.5 font-bold">
            {hemen && !gecti ? <Zap aria-hidden className="mt-0.5 size-5 shrink-0" /> : <CalendarClock aria-hidden className="mt-0.5 size-5 shrink-0" />}
            {gecti ? `Saati geçti: ${okunakliZaman(p.zaman!, dilim, simdi)} için planlanmıştı` : hemen ? "Onayladığın an yayınlanacak" : `${okunakliZaman(p.zaman!, dilim, simdi)} için planlandı`}
          </p>
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
          {p.claudeNotu && (
            <p className="mb-5 max-w-[60ch]">
              <b>Claude&apos;un notu:</b> {p.claudeNotu}
            </p>
          )}

          {engel && (
            <div className="mb-5 flex gap-3 rounded-alan bg-beyaz/70 p-4">
              <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <p className="font-bold">Onaylanabilmesi için düzelmesi gereken:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {denetim.hatalar.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-start gap-2.5">
            {!engel && (
              <EylemFormu eylem={onayla} gizli={{ id: p.id, surum: p.surum, ...(hemen ? { simdi: 1 } : {}) }} className="max-sm:w-full">
                <GonderDugmesi tur="sariUstu" className="max-sm:w-full" bekleyen="Onaylanıyor">
                  {hemen ? "Onayla, şimdi yayınla" : `Onayla, ${okunakliZamanda(p.zaman!, dilim, simdi)} yayınla`}
                </GonderDugmesi>
              </EylemFormu>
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
          <div className="relative hidden min-h-[320px] xl:col-start-3 xl:row-span-2 xl:row-start-1 xl:block">
            <div className="absolute inset-0 rounded-[14px] border border-cizgi bg-yuzey text-metin has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--odak)]">
              <div
                role="region"
                aria-label="Metinler ve etiketler"
                tabIndex={0}
                className="h-full overflow-y-auto rounded-[13px] p-5 pb-9 outline-none [mask-image:linear-gradient(to_bottom,black_calc(100%-36px),transparent)]"
              >
                <Uyarilar liste={denetim.uyarilar} />
                <MetinSutunu hedefler={p.hedefler} />
              </div>
            </div>
          </div>
        )}
      </div>

      <details open={sayfada} className={`group border-t-2 border-murekkep/12 ${sayfada ? "" : "xl:hidden"}`}>
        <summary className="flex min-h-[58px] items-center justify-between gap-3 px-5 font-bold sm:px-[26px]">
          Metinler ve etiketler
          <ChevronDown aria-hidden className="size-6 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-5 sm:px-[26px] sm:pb-[26px]">
          <Uyarilar liste={denetim.uyarilar} />
          <MetinOnizleme hedefler={p.hedefler} />
        </div>
      </details>
    </article>
  );
}

function Uyarilar({ liste }: { liste: string[] }) {
  if (!liste.length) return null;
  return (
    <ul className="mb-4 list-disc space-y-1 pl-5">
      {liste.map((u) => (
        <li key={u}>{u}</li>
      ))}
    </ul>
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
