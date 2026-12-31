import { ChevronDown, CircleAlert, ExternalLink, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { paylastim, vazgec, yenidenDene } from "@/app/(panel)/paylasimlar/eylemler";
import type { Video } from "@/lib/db/sema";
import { tamMetin } from "@/lib/metin";
import type { HedefTam } from "@/lib/paylasimlar";
import { TIKTOK_GIZLILIKLERI, YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "@/lib/platformlar/secenekler";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { yayinBicimi } from "@/lib/platformlar/video-kurallari";
import { gecenSure, okunakliZaman } from "@/lib/zaman";
import { dugmeSinifi } from "./dugme";
import { EllePaylas } from "./elle-paylas";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { MetinGovdesi } from "./metin-onizleme";
import { HedefHapi, HesapAdi } from "./parcalar";
import { EylemPenceresi } from "./pencere";

const sayi = new Intl.NumberFormat("tr-TR");

type Ozellik = { hedef: HedefTam; video: Video; paylasimId: string; dilim: string; simdi: Date; metinAcik: boolean };

/** Bir hesabın bu paylaşımdaki durumu ve o durumda yapılabilecekler. */
export function HedefKarti({ hedef: h, video, paylasimId, dilim, simdi, metinAcik }: Ozellik) {
  const yer = PLATFORM_ADI[h.platform];
  const ist = h.istatistik;
  return (
    <li id={h.id} className="p-5 target:bg-kehribar-zemin sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <HesapAdi hesap={h.hesap} boyut={30} />
          <span className="text-kucuk text-ikincil">{yayinBicimi(h.platform, video)}</span>
        </div>
        <HedefHapi durum={h.durum} />
      </div>

      {h.durum === "yayinlaniyor" && (
        <p className="mt-3.5 flex items-center gap-2.5 font-semibold text-mavi">
          <LoaderCircle aria-hidden className="size-5 animate-spin" />
          {h.asama ?? "Yükleniyor"}
        </p>
      )}
      {h.durum === "bekliyor" && h.hata && h.sonraki && (
        <p className="mt-3 text-kucuk text-ikincil">
          {h.hata} {h.sonraki > simdi ? `${okunakliZaman(h.sonraki, dilim, simdi)} gibi yeniden denenecek.` : "Birazdan yeniden denenecek."}
        </p>
      )}

      {h.durum === "yayinda" && (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-3">
          {h.baglanti && (
            <a href={h.baglanti} target="_blank" rel="noreferrer" className={dugmeSinifi("cerceve", true)}>
              <ExternalLink aria-hidden className="size-[18px]" />
              {yer}&apos;da aç
            </a>
          )}
          {ist && (
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              {(
                [
                  ["Görüntülenme", ist.izlenme],
                  ["Beğeni", ist.begeni],
                  ["Yorum", ist.yorum],
                  ["Paylaşma", ist.paylasma],
                  ["Kaydetme", ist.kaydetme],
                ] as const
              )
                .filter(([, d]) => d !== undefined)
                .map(([ad, d]) => (
                  <div key={ad} className="flex flex-col-reverse">
                    <dt className="text-kucuk text-ikincil">{ad}</dt>
                    <dd className="rakam text-orta leading-tight">{sayi.format(d!)}</dd>
                  </div>
                ))}
            </dl>
          )}
          <p className="text-kucuk text-ikincil">
            {h.bitti && `${okunakliZaman(h.bitti, dilim, simdi)} yayınlandı.`}
            {h.istatistikZamani && ` Sayılar ${gecenSure(h.istatistikZamani, simdi)} alındı.`}
          </p>
        </div>
      )}

      {h.uyari && (
        <p className="mt-3.5 flex gap-2.5 text-kucuk">
          <CircleAlert aria-hidden className="mt-px size-5 shrink-0 text-kehribar" />
          {h.uyari}
        </p>
      )}

      {h.durum === "hata" && (
        <div className="mt-3.5">
          <p className="max-w-[62ch] font-semibold">{h.hata}</p>
          <p className="mt-1 text-kucuk text-ikincil">Videon duruyor. Diğer hesaplar bundan etkilenmedi.</p>
          <div className="mt-4 flex flex-wrap items-start gap-2.5">
            <EylemFormu eylem={yenidenDene} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk bekleyen="Başlatılıyor">
                <RotateCw aria-hidden className="size-[18px]" />
                Yeniden dene
              </GonderDugmesi>
            </EylemFormu>
            <Link href={`/paylasimlar/${paylasimId}/duzenle`} className={dugmeSinifi("cerceve", true)}>
              Metni ya da saati değiştir
            </Link>
            <VazgecDugmesi hedef={h} />
          </div>
        </div>
      )}

      {h.durum === "belirsiz" && (
        <div className="mt-3.5">
          <p className="max-w-[62ch] font-semibold">{h.hata ?? "Videonun çıkıp çıkmadığı öğrenilemedi."}</p>
          <p className="mt-1 text-kucuk text-ikincil">Aynı video iki kez çıkmasın diye kendiliğinden yeniden denenmedi. {yer}&apos;da hesabına bakıp seç:</p>
          <div className="mt-4 flex flex-wrap items-start gap-2.5">
            <EylemFormu eylem={paylastim} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk>Video orada, yayınlandı</GonderDugmesi>
            </EylemFormu>
            <EylemFormu eylem={yenidenDene} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk tur="cerceve">
                Yok, yeniden yayınla
              </GonderDugmesi>
            </EylemFormu>
            <VazgecDugmesi hedef={h} />
          </div>
        </div>
      )}

      {(h.durum === "elle_bekliyor" || h.durum === "gelen_kutusunda") && (
        <>
          <EllePaylas
            hedefId={h.id}
            platform={h.platform}
            hesapAdi={h.hesap.kullaniciAdi ?? h.hesap.ad}
            gelenKutusu={h.durum === "gelen_kutusunda"}
            videoUrl={video.dosyaUrl}
            dosyaAdi={`${video.ad.replace(/[^\p{L}\p{N} _-]+/gu, "").slice(0, 60) || "video"}.mp4`}
            baslik={h.baslik}
            metin={tamMetin(h.platform, h)}
            yapayZeka={h.ayarlar.yapayZeka === true}
          />
          <div className="mt-4">
            <VazgecDugmesi hedef={h} />
          </div>
        </>
      )}

      <details open={metinAcik} className="group mt-4">
        <summary className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-alan px-2 font-semibold text-ikincil hover:text-metin">
          <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
          Metin ve ayarlar
        </summary>
        <div className="mt-1 rounded-alan bg-yuzey-2 p-4">
          {h.baslik && <p className="text-orta font-bold break-words">{h.baslik}</p>}
          <MetinGovdesi metin={tamMetin(h.platform, h)} />
          <p className="mt-4 text-kucuk text-ikincil">{ayarOzeti(h).join(" · ")}</p>
        </div>
      </details>
    </li>
  );
}

function VazgecDugmesi({ hedef: h }: { hedef: HedefTam }) {
  return (
    <EylemPenceresi
      dugme="Bu hesaptan vazgeç"
      dugmeTuru="yumusak"
      dugmeKucuk
      baslik={`${PLATFORM_ADI[h.platform]}'da yayınlanmasın mı?`}
      eylem={vazgec}
      gizli={{ hedef: h.id }}
      onayYazisi="Evet, vazgeç"
      vazgecYazisi="Kalsın"
    >
      Bu paylaşım {h.hesap.kullaniciAdi ?? h.hesap.ad} hesabı için kapanır. Diğer hesaplar etkilenmez.
    </EylemPenceresi>
  );
}

function ayarOzeti(h: HedefTam): string[] {
  const a = h.ayarlar;
  const s: string[] = [];
  if (h.platform === "youtube") {
    if (h.etiketler.length) s.push(`Arama etiketleri: ${h.etiketler.join(", ")}`);
    if (a.gizlilik) s.push(YOUTUBE_GIZLILIKLERI[a.gizlilik] ?? a.gizlilik);
    if (a.kategori) s.push(YOUTUBE_KATEGORILERI[a.kategori] ?? a.kategori);
    s.push(a.cocukIcin ? "Çocuklar için" : "Çocuklar için değil");
  }
  if (h.platform === "tiktok" && h.hesap.baglantiTuru === "api") {
    s.push(a.mod === "dogrudan" ? `Doğrudan yayın: ${TIKTOK_GIZLILIKLERI[a.gizlilik ?? ""] ?? "görünürlük seçilmemiş"}` : "TikTok gelen kutuna taslak olarak gider");
  }
  if (h.platform === "instagram") s.push(a.akistaGoster === false ? "Yalnızca Reels sekmesinde" : "Reels ve profil akışında");
  if (h.hesap.baglantiTuru === "elle") s.push("Saati gelince senin paylaşman için hazırlanır");
  s.push(a.yapayZeka ? "Yapay zekâ etiketi açık" : "Yapay zekâ etiketi kapalı");
  return s;
}
