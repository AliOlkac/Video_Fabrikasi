import { CalendarClock, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Canli } from "@/bilesenler/canli";
import { CapayaGit } from "@/bilesenler/capaya-git";
import { dugmeSinifi, type DugmeTuru } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { HedefKarti } from "@/bilesenler/hedef-karti";
import { KareTamamla } from "@/bilesenler/kare-tamamla";
import { OnayKarti } from "@/bilesenler/onay-karti";
import { Bolum, DurumHapi, SayfaBasligi } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { SimdiYayinla } from "@/bilesenler/simdi-yayinla";
import { VideoYani } from "@/bilesenler/video-yani";
import { ayarOku } from "@/lib/ayarlar";
import { eksikKareler } from "@/lib/eksik-kareler";
import { sendenBekliyor } from "@/lib/masa";
import { paylasimOlaylari } from "@/lib/olay";
import { denetle, oncekiYayinlar, paylasimGetir, type PaylasimTam } from "@/lib/paylasimlar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { buyukBasla, okunakliZaman, okunakliZamanda, sureMetni } from "@/lib/zaman";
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
  const onceki = onayda ? (await oncekiYayinlar([p], dilim)).get(p.id) : undefined;
  const bekleyenVar = p.hedefler.some((h) => ["bekliyor", "hata", "elle_bekliyor"].includes(h.durum));
  const canli = ["yayinlaniyor", "sirada"].includes(p.genel);
  // Yöneticinin iş yapacağı hesap aranmasın, en üstte dursun.
  const hedefler = [...p.hedefler].sort((a, b) => Number(sendenBekliyor(b)) - Number(sendenBekliyor(a)));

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
        <OnayKarti key={p.surum} paylasim={p} denetim={denetle(p.video, p.hedefler)} onceki={onceki} dilim={dilim} simdi={simdi} sayfada />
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

          <Bolum className="" baslik="Hesaplar">
            <ul className="kart satirlar overflow-hidden">
              {hedefler.map((h) => (
                <HedefKarti key={h.id} hedef={h} paylasim={p} dilim={dilim} simdi={simdi} metinAcik={h.durum === "bekliyor"} />
              ))}
            </ul>
            <CapayaGit />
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
                <p className="min-w-0 flex-1 basis-[240px] break-words">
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
  const duzenle = (tur: DugmeTuru) => (
    <Link href={`/paylasimlar/${p.id}/duzenle`} className={dugmeSinifi(tur, false, "max-sm:flex-1")}>
      <Pencil aria-hidden className="size-[18px]" />
      Düzenle
    </Link>
  );
  // İleri bir saati olan paylaşım onaylanınca saatini bekler; saati olmayan hemen çıkar, o yüzden önce sorulur.
  const ileride = p.zaman && p.zaman > simdi ? p.zaman : null;
  const onay = (ad: string, tur: DugmeTuru) =>
    ileride ? (
      <EylemFormu eylem={onayla} gizli={{ id: p.id, surum: p.surum }} className="max-sm:w-full">
        <GonderDugmesi tur={tur} className="max-sm:w-full" bekleyen="Onaylanıyor">
          {ad}, {okunakliZamanda(ileride, dilim, simdi)} yayınla
        </GonderDugmesi>
      </EylemFormu>
    ) : (
      <SimdiYayinla paylasim={p} ad={`${ad}, şimdi yayınla`} tur={tur} />
    );

  if (p.durum === "duzeltme") {
    return (
      <section className="kart p-5 sm:p-6">
        <h2 className="text-bolum">{p.yoneticiNotu ? "Claude'dan düzeltme bekliyor" : "Yayını durdurdun"}</h2>
        {p.yoneticiNotu && (
          <p className="mt-2 max-w-[62ch] break-words">
            <b>Notun:</b> {p.yoneticiNotu}
          </p>
        )}
        <p className="mt-1 max-w-[62ch] text-ikincil">
          {p.yoneticiNotu ? 'Claude\'a "geri gönderdiklerime bak" dediğinde bu notu okur ve paylaşımı düzeltilmiş hâliyle önüne getirir.' : "Sen yeniden onaylayana kadar hiçbir yerde yayınlanmaz."}
        </p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5">
          {duzenle("ana")}
          {onay("Bu hâliyle onayla", "cerceve")}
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
          {onay("Onayla", "ana")}
          {duzenle("cerceve")}
        </div>
      </section>
    );
  }
  if (p.genel === "planlandi") {
    return (
      <section className="kart p-5 sm:p-6">
        <h2 className="flex gap-3 text-bolum">
          <CalendarClock aria-hidden className="mt-0.5 size-6 shrink-0 text-ikincil" />
          {buyukBasla(okunakliZamanda(p.zaman!, dilim, simdi))} yayınlanacak
        </h2>
        <p className="mt-2 text-ikincil">{p.onaylayan === "marka_kurali" ? "Bu marka onaysız yayına açık olduğu için kendiliğinden planlandı." : "Onayladın, saatini bekliyor."}</p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5 max-sm:*:flex-1">
          {duzenle("cerceve")}
          <SimdiYayinla paylasim={p} ad="Şimdi yayınla" />
          <EylemPenceresi dugme="Yayını durdur" baslik="Yayın durdurulsun mu?" eylem={geriGonder} gizli={{ id: p.id, surum: p.surum }} onayYazisi="Yayını durdur">
            <p>Sen yeniden onaylayana kadar yayınlanmaz. Claude&apos;un bir şeyi değiştirmesini istiyorsan yaz; istemiyorsan boş bırak.</p>
            <textarea name="not" maxLength={1000} aria-label="Düzeltme notun (istersen)" placeholder="Neyi değiştirsin? (istersen)" className="alan mt-4 text-metin" />
          </EylemPenceresi>
        </div>
      </section>
    );
  }
  return null;
}
