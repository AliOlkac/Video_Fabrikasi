import { CalendarPlus, Download } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DugmeBag, dugmeSinifi } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { KapakSecici } from "@/bilesenler/kapak-secici";
import { KareTamamla } from "@/bilesenler/kare-tamamla";
import { Bolum, Etiket, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { VideoOynatici } from "@/bilesenler/video-oynatici";
import { YayinSatiri } from "@/bilesenler/yayin-satiri";
import { ayarOku } from "@/lib/ayarlar";
import { MB } from "@/lib/depo";
import { eksikKareler } from "@/lib/eksik-kareler";
import { markalariGetir } from "@/lib/markalar";
import { yayinAni } from "@/lib/masa";
import { paylasimlariGetir } from "@/lib/paylasimlar";
import { PLATFORMLAR, PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { videoSorunlari } from "@/lib/platformlar/video-kurallari";
import { videoGetir, yuklemeyiTamamla } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { okunakliZaman, sureMetni } from "@/lib/zaman";
import { videoyuKaydet, videoyuSil } from "../eylemler";

export const metadata: Metadata = { title: "Video" };

export default async function VideoSayfasi({ params }: { params: Promise<{ id: string }> }) {
  await yoneticiGerekli();
  const { id } = await params;
  let v = await videoGetir(id);
  if (!v) notFound();
  if (v.durum === "yukleniyor") v = await yuklemeyiTamamla(id, { kim: "sistem" }).catch(() => v!);
  const [markalar, paylasimlar, dilim] = await Promise.all([markalariGetir(), paylasimlariGetir({ videoId: id, sinir: 50 }), ayarOku("saatDilimi")]);
  const simdi = new Date();
  const hazir = v.durum === "hazir";
  const bilgiler = [
    sureMetni(v.sureSn),
    v.genislik && v.yukseklik ? `${v.genislik}×${v.yukseklik}` : "",
    v.boyut ? `${Math.max(1, Math.round(v.boyut / MB))} MB` : "",
    `${v.kaynak === "claude" ? "Claude ekledi" : "Sen yükledin"}, ${okunakliZaman(v.olusturuldu, dilim, simdi)}`,
  ].filter(Boolean);
  const engeller = hazir ? PLATFORMLAR.flatMap((p) => videoSorunlari(p, v).map((s) => `${PLATFORM_ADI[p]}: ${s.mesaj}`)) : [];

  return (
    <>
      <KareTamamla videolar={eksikKareler([v])} />
      <SayfaBasligi geri={{ href: "/videolar", ad: "Videolar" }} baslik={v.ad} alt={bilgiler.join(" · ")}>
        {hazir && (
          <DugmeBag href={`/paylasimlar/yeni?video=${v.id}`}>
            <CalendarPlus aria-hidden className="size-5" />
            Paylaşım hazırla
          </DugmeBag>
        )}
      </SayfaBasligi>

      {v.durum === "yukleniyor" && <Uyari baslik="Video yükleniyor">Dosya depoya ulaşınca kullanıma açılır. Bu birkaç dakika sürebilir.</Uyari>}
      {v.durum === "hata" && (
        <Uyari ton="uyari" baslik="Bu video kullanılamıyor">
          {v.hata} Silip yeniden yükleyebilirsin.
        </Uyari>
      )}
      {v.durum === "temizlendi" && <Uyari baslik="Video dosyası silindi">Yayınlandığı için depoda yer açmak üzere dosyası silindi. Paylaşım geçmişi aşağıda duruyor.</Uyari>}

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="mx-auto w-[min(280px,72vw)] lg:w-full">
          <VideoOynatici key={v.kapakUrl} url={v.dosyaUrl} kapak={v.kapakUrl} ad={v.ad} genislik={v.genislik} yukseklik={v.yukseklik} />
          {hazir && v.dosyaUrl && (
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <KapakSecici videoId={v.id} url={v.dosyaUrl} kapakVar={Boolean(v.kapakUrl)} />
              <a href={`${v.dosyaUrl}?download=1`} className={dugmeSinifi("cerceve", true)}>
                <Download aria-hidden className="size-[18px]" />
                İndir
              </a>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <EylemFormu eylem={videoyuKaydet} gizli={{ id: v.id }} className="kart space-y-5 p-5 sm:p-6">
            <div>
              <Etiket id="ad" yardim="Yalnızca panelde görünür; paylaşımın başlığı ayrı yazılır.">
                Videonun adı
              </Etiket>
              <input id="ad" name="ad" required maxLength={120} defaultValue={v.ad} aria-describedby="ad-yardim" className="alan" />
            </div>
            <div>
              <Etiket id="notlar" yardim="Videoda ne oluyor, öne çıkan an hangisi? Claude açıklamaları yazarken bunu okur.">
                Claude için not
              </Etiket>
              <textarea id="notlar" name="notlar" maxLength={4000} defaultValue={v.notlar} aria-describedby="notlar-yardim" className="alan" />
            </div>
            <div>
              <Etiket id="marka">Marka</Etiket>
              <select id="marka" name="marka" defaultValue={v.markaId ?? ""} className="alan">
                <option value="">Markasız</option>
                {markalar.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.ad}
                  </option>
                ))}
              </select>
            </div>
            <GonderDugmesi bekleyen="Kaydediliyor">Kaydet</GonderDugmesi>
          </EylemFormu>

          {engeller.length > 0 && (
            <div className="mt-5">
              <Uyari ton="uyari" baslik="Bazı yerlere uygun olmayabilir">
                <ul className="list-disc space-y-1 pl-5">
                  {engeller.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Uyari>
            </div>
          )}

          {paylasimlar.length > 0 && (
            <Bolum baslik="Paylaşımları">
              <ul className="kart satirlar overflow-hidden">
                {paylasimlar.map((p) => (
                  <YayinSatiri key={p.id} an={p.zaman || p.onaylandi ? yayinAni(p) : null} paylasim={p} dilim={dilim} simdi={simdi} />
                ))}
              </ul>
            </Bolum>
          )}

          <div className="mt-10">
            <EylemPenceresi
              dugme="Videoyu sil"
              dugmeTuru="tehlike"
              baslik="Bu video silinsin mi?"
              eylem={videoyuSil}
              gizli={{ id: v.id }}
              onayYazisi="Evet, sil"
              onayTuru="tehlike"
              vazgecYazisi="Hayır, kalsın"
            >
              Dosya depodan kalıcı olarak silinir. Yayınlanmış paylaşımlar platformlarda kalır.
            </EylemPenceresi>
          </div>
        </div>
      </div>
    </>
  );
}
