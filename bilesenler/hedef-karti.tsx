import { ChevronDown, CircleAlert, ExternalLink, FileUp, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { geriAl, gordum, paylastim, vazgec, yenidenDene } from "@/app/(panel)/paylasimlar/eylemler";
import { tamMetin } from "@/lib/metin";
import { dosyaSorunu, sayilarAlindi } from "@/lib/paylasim-durumu";
import { elleIsaretlendi, type HedefTam, type PaylasimTam } from "@/lib/paylasimlar";
import { PLATFORM_ADI, PLATFORMDA } from "@/lib/platformlar/tipler";
import { yayinBicimi } from "@/lib/platformlar/video-kurallari";
import { buyukBasla, gecenSure, okunakliZamanda } from "@/lib/zaman";
import { dugmeSinifi } from "./dugme";
import { EllePaylas } from "./elle-paylas";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { AramaEtiketleri, AyarSatirlari, MetinGovdesi } from "./metin-onizleme";
import { Hap, HedefHapi, HesapAdi } from "./parcalar";
import { EylemPenceresi } from "./pencere";

const sayi = new Intl.NumberFormat("tr-TR");

type Ozellik = { hedef: HedefTam; paylasim: PaylasimTam; dilim: string; simdi: Date; metinAcik: boolean };

/** Bir hesabın bu paylaşımdaki durumu ve o durumda yapılabilecekler. */
export function HedefKarti({ hedef: h, paylasim: p, dilim, simdi, metinAcik }: Ozellik) {
  const { video } = p;
  const ist = h.istatistik;
  const alindi = sayilarAlindi(h);
  const dosyada = h.durum === "hata" && dosyaSorunu(h.hataKodu);
  const ne = (an: Date) => buyukBasla(okunakliZamanda(an, dilim, simdi));
  return (
    <li id={h.id} className="p-5 data-hedef:bg-kehribar-zemin sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <HesapAdi hesap={h.hesap} boyut={30} />
          <span className="text-kucuk text-ikincil">{yayinBicimi(h.platform, video)}</span>
        </div>
        {/* Onay almamış paylaşımda hesapların ayrı bir durumu yoktur. */}
        {h.durum !== "bekliyor" ? <HedefHapi durum={h.durum} /> : p.durum === "onaylandi" && <Hap>{p.genel === "planlandi" ? "Planlandı" : "Sırada"}</Hap>}
      </div>

      {h.durum === "yayinlaniyor" && (
        <p className="mt-3.5 flex items-center gap-2.5 font-semibold text-mavi">
          <LoaderCircle aria-hidden className="size-5 animate-spin" />
          {h.asama ?? "Yükleniyor"}
        </p>
      )}
      {h.durum === "bekliyor" && h.hata && h.sonraki && (
        <p className="mt-3 text-kucuk text-ikincil">
          {h.hata} {h.sonraki > simdi ? `${ne(h.sonraki)} yeniden denenecek.` : "Birazdan yeniden denenecek."}
        </p>
      )}

      {h.durum === "yayinda" && (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-3">
          {h.baglanti && (
            <a href={h.baglanti} target="_blank" rel="noreferrer" className={dugmeSinifi("cerceve", true)}>
              <ExternalLink aria-hidden className="size-[18px]" />
              {PLATFORMDA[h.platform]} aç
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
            {h.bitti && `${ne(h.bitti)} yayınlandı.`}
            {alindi && ` Sayılar ${gecenSure(alindi, simdi)} alındı.`}
          </p>
        </div>
      )}
      {elleIsaretlendi(h) && <ElleIsaret hedef={h} />}

      {h.uyari && (
        <div className="mt-3.5 flex flex-wrap items-start gap-x-4 gap-y-2.5">
          <p className="flex min-w-0 flex-1 basis-[260px] gap-2.5 text-kucuk">
            <CircleAlert aria-hidden className="mt-px size-5 shrink-0 text-kehribar" />
            {h.uyari}
          </p>
          {h.durum === "yayinda" && !h.uyariGoruldu && (
            <EylemFormu eylem={gordum} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk tur="cerceve">
                Tamam, gördüm
              </GonderDugmesi>
            </EylemFormu>
          )}
        </div>
      )}

      {h.durum === "hata" && (
        <div className="mt-3.5">
          <p className="max-w-[62ch] font-semibold">{h.hata}</p>
          <p className="mt-1 max-w-[62ch] text-kucuk text-ikincil">
            {dosyada ? "Aynı dosya yeniden gönderilirse yine takılır. Düzelttiğin videoyu yükle; metinlerin yeni paylaşıma taşınır." : "Videon duruyor. Diğer hesaplar bundan etkilenmedi."}
          </p>
          <div className="mt-4 flex flex-wrap items-start gap-2.5 max-sm:*:flex-1">
            {dosyada && (
              <Link href={`/paylasimlar/yeni?kopya=${p.id}&hesap=${h.hesapId}`} className={dugmeSinifi("ana", true)}>
                <FileUp aria-hidden className="size-[18px]" />
                Düzeltilmiş videoyu seç
              </Link>
            )}
            <EylemFormu eylem={yenidenDene} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk tur={dosyada ? "cerceve" : "ana"} className="max-sm:w-full" bekleyen="Başlatılıyor">
                <RotateCw aria-hidden className="size-[18px]" />
                {dosyada ? "Yine de dene" : "Yeniden dene"}
              </GonderDugmesi>
            </EylemFormu>
            {!dosyada && (
              <Link href={`/paylasimlar/${p.id}/duzenle`} className={dugmeSinifi("cerceve", true)}>
                Metni ya da saati değiştir
              </Link>
            )}
            <VazgecDugmesi hedef={h} />
          </div>
        </div>
      )}

      {h.durum === "belirsiz" && (
        <div className="mt-3.5">
          <p className="max-w-[62ch] font-semibold">{h.hata ?? "Videonun çıkıp çıkmadığı öğrenilemedi."}</p>
          <p className="mt-1 max-w-[62ch] text-kucuk text-ikincil">Aynı video iki kez çıkmasın diye kendiliğinden yeniden denenmedi. {PLATFORMDA[h.platform]} hesabına bakıp seç:</p>
          <div className="mt-4 flex flex-wrap items-start gap-2.5 max-sm:*:flex-1">
            <EylemFormu eylem={paylastim} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk className="max-sm:w-full">
                Video orada, yayınlandı
              </GonderDugmesi>
            </EylemFormu>
            <EylemFormu eylem={yenidenDene} gizli={{ hedef: h.id }}>
              <GonderDugmesi kucuk tur="cerceve" className="max-sm:w-full">
                Yok, yeniden yayınla
              </GonderDugmesi>
            </EylemFormu>
            <VazgecDugmesi hedef={h} />
          </div>
        </div>
      )}
      {(h.durum === "hata" || h.durum === "belirsiz") && h.hataTeknik && (
        <Acilan ad="Teknik bilgi">
          <p className="text-kucuk break-words">
            {PLATFORM_ADI[h.platform]} şunu bildirdi: <q lang="en">{h.hataTeknik}</q>
          </p>
          <p className="mt-2 text-kucuk text-ikincil">Anlamadıysan Claude&apos;a sor; bu yazıyı o da görüyor.</p>
        </Acilan>
      )}

      {(h.durum === "elle_bekliyor" || h.durum === "gelen_kutusunda") && (
        <>
          <EllePaylas
            hedefId={h.id}
            platform={h.platform}
            gelenKutusu={h.durum === "gelen_kutusunda"}
            videoUrl={video.dosyaUrl}
            dosyaAdi={`${video.ad.replace(/[^\p{L}\p{N} _-]+/gu, "").slice(0, 60) || "video"}.mp4`}
            baslik={h.baslik}
            metin={tamMetin(h.platform, h)}
            yapayZeka={h.ayarlar.yapayZeka === true}
          />
          <div className="mt-5">
            <VazgecDugmesi hedef={h} />
          </div>
        </>
      )}

      <Acilan ad="Metin ve ayarlar" acik={metinAcik}>
        {h.baslik && <p className="text-orta font-bold break-words">{h.baslik}</p>}
        <MetinGovdesi metin={tamMetin(h.platform, h)} />
        {h.platform === "youtube" && h.etiketler.length > 0 && <AramaEtiketleri etiketler={h.etiketler} />}
        <div className="mt-4">
          <AyarSatirlari hedef={h} />
        </div>
      </Acilan>
    </li>
  );
}

function Acilan({ ad, acik, children }: { ad: string; acik?: boolean; children: React.ReactNode }) {
  return (
    <details open={acik} className="group mt-4">
      <summary className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-alan px-2 font-semibold text-ikincil hover:text-metin">
        <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
        {ad}
      </summary>
      <div className="mt-1 rounded-alan bg-yuzey-2 p-4">{children}</div>
    </details>
  );
}

/** "Paylaştım" dendikten sonra: bağlantı istenirse eklenir, yanlışlıkla basıldıysa geri alınır. */
function ElleIsaret({ hedef: h }: { hedef: HedefTam }) {
  return (
    <div className="mt-3.5 flex flex-wrap items-end gap-2.5">
      {!h.baglanti && (
        <EylemFormu eylem={paylastim} gizli={{ hedef: h.id }} className="min-w-0 flex-1 basis-[300px]">
          <label htmlFor={`bag-${h.id}`} className="mb-1.5 block text-kucuk font-semibold text-ikincil">
            Gönderinin bağlantısı (istersen)
          </label>
          <div className="flex gap-2.5">
            <input id={`bag-${h.id}`} name="baglanti" type="url" inputMode="url" required placeholder="https://" className="alan min-w-0 flex-1" />
            <GonderDugmesi kucuk tur="cerceve">
              Ekle
            </GonderDugmesi>
          </div>
        </EylemFormu>
      )}
      <EylemFormu eylem={geriAl} gizli={{ hedef: h.id }}>
        <GonderDugmesi kucuk tur="yumusak" className="min-h-[50px]">
          Paylaşmadım, geri al
        </GonderDugmesi>
      </EylemFormu>
    </div>
  );
}

function VazgecDugmesi({ hedef: h }: { hedef: HedefTam }) {
  return (
    <EylemPenceresi
      dugme="Bu hesaptan vazgeç"
      dugmeTuru="yumusak"
      dugmeKucuk
      baslik={`${PLATFORMDA[h.platform]} yayınlanmasın mı?`}
      eylem={vazgec}
      gizli={{ hedef: h.id }}
      onayYazisi="Evet, vazgeç"
      vazgecYazisi="Kalsın"
    >
      Bu paylaşım {h.hesap.kullaniciAdi ?? h.hesap.ad} hesabı için kapanır. Diğer hesaplar etkilenmez.
    </EylemPenceresi>
  );
}
