import { CalendarClock, Pencil, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Canli } from "@/bilesenler/canli";
import { dugmeSinifi } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { HedefKarti } from "@/bilesenler/hedef-karti";
import { KareTamamla } from "@/bilesenler/kare-tamamla";
import { OnayKarti } from "@/bilesenler/onay-karti";
import { Bolum, DurumHapi, SayfaBasligi } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { VideoYani } from "@/bilesenler/video-yani";
import { ayarOku } from "@/lib/ayarlar";
import { eksikKareler } from "@/lib/eksik-kareler";
import { paylasimOlaylari } from "@/lib/olay";
import { denetle, paylasimGetir, type PaylasimTam } from "@/lib/paylasimlar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { okunakliZaman, sureMetni } from "@/lib/zaman";
import { geriGonder, iptalEt, onayla } from "../eylemler";

export const metadata: Metadata = { title: "Paylaşım" };

const KIM = { yonetici: "Sen", claude: "Claude", sistem: "Panel" } as const;

export default async function PaylasimSayfasi({ params }: { params: Promise<{ id: string }> }) {
  await yoneticiGerekli();
  const { id } = await params;
  const [p, dilim, olaylar] = await Promise.all([paylasimGetir(id), ayarOku("saatDilimi"), paylasimOlaylari(id)]);
  if (!p) notFound();
  const simdi = new Date();
  const onayda = p.durum === "onay_bekliyor";
  const bekleyenVar = p.hedefler.some((h) => ["bekliyor", "hata", "elle_bekliyor"].includes(h.durum));
  const canli = ["yayinlaniyor", "sirada"].includes(p.genel);

  return (
    <>
      <Canli surekli={canli} />
      <KareTamamla videolar={eksikKareler([p.video])} />
      <SayfaBasligi
        geri={{ href: "/paylasimlar", ad: "Yayın akışı" }}
        baslik={p.ad}
        alt={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <DurumHapi durum={p.genel} />
            {p.marka && (
              <span className="inline-flex items-center gap-2 font-semibold">
                <span aria-hidden className="size-3 rounded-full" style={{ background: p.marka.renk }} />
                {p.marka.ad}
              </span>
            )}
            {p.zaman && <span>{okunakliZaman(p.zaman, dilim, simdi)}</span>}
          </span>
        }
      />

      {onayda ? (
        <OnayKarti key={p.surum} paylasim={p} denetim={denetle(p.video, p.hedefler)} dilim={dilim} simdi={simdi} metinlerAcik baslikBag={false} />
      ) : (
        <KararKutusu paylasim={p} dilim={dilim} simdi={simdi} />
      )}

      {!onayda && (
        <div className="mt-8 grid items-start gap-7 lg:grid-cols-[230px_minmax(0,1fr)]">
          <VideoYani video={p.video}>
            <Link href={`/videolar/${p.videoId}`} className="bag">
              {p.video.ad}
            </Link>
            {p.video.sureSn ? <span className="block text-ikincil">{sureMetni(p.video.sureSn)}</span> : null}
          </VideoYani>

          <Bolum className="min-w-0" baslik="Hesaplar">
            <ul className="kart satirlar overflow-hidden">
              {p.hedefler.map((h) => (
                <HedefKarti key={h.id} hedef={h} video={p.video} paylasimId={p.id} dilim={dilim} simdi={simdi} metinAcik={h.durum === "bekliyor"} />
              ))}
            </ul>
          </Bolum>
        </div>
      )}

      {olaylar.length > 0 && (
        <Bolum baslik="Neler oldu">
          <ol className="kart satirlar px-5 sm:px-6">
            {olaylar.map((o) => (
              <li key={o.id} className="flex flex-wrap gap-x-4 gap-y-0.5 py-3.5">
                <time dateTime={o.zaman.toISOString()} className="w-[172px] shrink-0 text-kucuk text-ikincil">
                  {okunakliZaman(o.zaman, dilim, simdi)}
                </time>
                <p className="min-w-0 flex-1 basis-[240px]">
                  <b>{KIM[o.kim]}:</b> {o.metin}
                </p>
              </li>
            ))}
          </ol>
        </Bolum>
      )}

      {p.durum !== "iptal" && bekleyenVar && (
        <div className="mt-10">
          <EylemPenceresi
            dugme="Paylaşımı iptal et"
            dugmeTuru="tehlike"
            baslik="Bu paylaşım iptal edilsin mi?"
            eylem={iptalEt}
            gizli={{ id: p.id, surum: p.surum }}
            onayYazisi="Evet, iptal et"
            onayTuru="tehlike"
            vazgecYazisi="Hayır, kalsın"
          >
            Henüz çıkmamış hesaplarda yayınlanmaz. Yayınlanmış olanlar yerinde kalır, videon silinmez.
          </EylemPenceresi>
        </div>
      )}
    </>
  );
}

/** Onay dışındaki durumlarda yöneticinin yapabilecekleri */
function KararKutusu({ paylasim: p, dilim, simdi }: { paylasim: PaylasimTam; dilim: string; simdi: Date }) {
  const duzenle = (
    <Link href={`/paylasimlar/${p.id}/duzenle`} className={dugmeSinifi("cerceve")}>
      <Pencil aria-hidden className="size-[18px]" />
      Düzenle
    </Link>
  );
  const onayDugmesi = (ad: string, simdiYayinla: boolean) => (
    <EylemFormu eylem={onayla} gizli={{ id: p.id, surum: p.surum, ...(simdiYayinla ? { simdi: 1 } : {}) }}>
      <GonderDugmesi bekleyen="Onaylanıyor">{ad}</GonderDugmesi>
    </EylemFormu>
  );
  const ileride = Boolean(p.zaman && p.zaman > simdi);

  if (p.durum === "duzeltme") {
    return (
      <section className="kart p-5 sm:p-6">
        <h2 className="text-bolum">Claude&apos;dan düzeltme bekliyor</h2>
        <p className="mt-2 max-w-[62ch]">
          <b>Notun:</b> {p.yoneticiNotu}
        </p>
        <p className="mt-1 max-w-[62ch] text-ikincil">Claude&apos;a &quot;geri gönderdiklerime bak&quot; dediğinde bu notu okur ve paylaşımı düzeltilmiş hâliyle önüne getirir.</p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5">
          {duzenle}
          {onayDugmesi(ileride ? "Bu hâliyle onayla" : "Bu hâliyle şimdi yayınla", !ileride)}
        </div>
      </section>
    );
  }
  if (p.durum === "taslak") {
    return (
      <section className="kart p-5 sm:p-6">
        <h2 className="text-bolum">Bu bir taslak</h2>
        <p className="mt-2 text-ikincil">Sen onaylayana kadar hiçbir yerde yayınlanmaz.</p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5">
          {onayDugmesi(ileride ? "Onayla ve planla" : "Onayla, şimdi yayınla", !ileride)}
          {duzenle}
        </div>
      </section>
    );
  }
  if (p.genel === "planlandi") {
    return (
      <section className="kart p-5 sm:p-6">
        <h2 className="flex items-center gap-3 text-bolum">
          <CalendarClock aria-hidden className="size-6 shrink-0 text-ikincil" />
          {okunakliZaman(p.zaman!, dilim, simdi)} yayınlanacak
        </h2>
        <p className="mt-2 text-ikincil">{p.onaylayan === "marka_kurali" ? "Bu marka onaysız yayına açık olduğu için kendiliğinden planlandı." : "Onayladın, saatini bekliyor."}</p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5">
          {duzenle}
          <EylemPenceresi
            dugme={
              <>
                <Zap aria-hidden className="size-[18px]" />
                Şimdi yayınla
              </>
            }
            baslik="Saati beklemeden yayınlansın mı?"
            eylem={onayla}
            gizli={{ id: p.id, surum: p.surum, simdi: 1 }}
            onayYazisi="Evet, şimdi yayınla"
          >
            Bütün hesaplarda yayın hemen başlar ve geri alınamaz.
          </EylemPenceresi>
          <EylemPenceresi dugme="Yayını durdur" baslik="Yayın durdurulsun mu?" eylem={geriGonder} gizli={{ id: p.id, surum: p.surum }} onayYazisi="Durdur ve geri gönder">
            <p>Paylaşım düzeltilmek üzere Claude&apos;a döner, sen yeniden onaylayana kadar yayınlanmaz.</p>
            <textarea name="not" required maxLength={1000} aria-label="Düzeltme notun" placeholder="Neyi değiştirsin?" className="alan mt-4 text-metin" />
          </EylemPenceresi>
        </div>
      </section>
    );
  }
  return null;
}
