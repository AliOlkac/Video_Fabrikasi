import { Check } from "lucide-react";
import { DisBag, Yazi } from "@/bilesenler/adimlar";
import { AnahtarUret } from "@/bilesenler/anahtar-uret";
import type { OrtamKalemi } from "@/lib/ortam";
import { VERCEL } from "@/lib/vercel-baglari";

/** Panel Vercel'e ilk kurulduğunda açılan sayfa: neyin tamam, neyin eksik olduğu ve sırayla ne yapılacağı */
export function IlkKurulum({ durum }: { durum: Record<OrtamKalemi, string | null> }) {
  return (
    <>
      <h2 className="text-baslik">Kurulum bitmek üzere</h2>
      <p className="mt-2 text-ikincil">Panel çalışıyor. Açılması için Vercel&apos;deki projende şunları tamamla.</p>
      <ol className="mt-6 space-y-4">
        <Adim no={1} baslik="Depoları ekle" tamam={!durum.veritabani && !durum.depo} bag={<DisBag href={VERCEL.depo}>Storage sayfasını aç</DisBag>}>
          <Kalem ad="Veritabanı" tamam={!durum.veritabani}>
            <Yazi>Create Database</Yazi> &gt; <Yazi>Neon</Yazi>. Bölge <Yazi>Frankfurt</Yazi>, plan <Yazi>Free</Yazi>. Ön ek (prefix) sorarsa boş bırak.
          </Kalem>
          <Kalem ad="Video deposu" tamam={!durum.depo}>
            <Yazi>Create Database</Yazi> &gt; <Yazi>Blob</Yazi>. Erişim <Yazi>Public</Yazi>, bölge <Yazi>Frankfurt</Yazi>. Bu ikisi sonradan değiştirilemez.
          </Kalem>
        </Adim>
        <Adim no={2} baslik="İki gizli bilgiyi yaz" tamam={!durum.sifre && !durum.anahtar} bag={<DisBag href={VERCEL.degiskenler}>Environment Variables sayfasını aç</DisBag>}>
          <Kalem ad="PANEL_SIFRESI" kod tamam={!durum.sifre}>
            {durum.sifre}
          </Kalem>
          <Kalem ad="GIZLI_ANAHTAR" kod tamam={!durum.anahtar}>
            {durum.anahtar}
            <AnahtarUret />
          </Kalem>
        </Adim>
        <Adim no={3} baslik="Paneli yeniden yayınla" bag={<DisBag href={VERCEL.kurulumlar}>Deployments sayfasını aç</DisBag>}>
          <li className="text-ikincil">
            En üstteki kurulumun yanındaki üç noktaya bas, <Yazi>Redeploy</Yazi> de. Bitince bu sayfayı yenile; giriş ekranı gelir.
          </li>
        </Adim>
      </ol>
    </>
  );
}

function Adim({ no, baslik, tamam, bag, children }: { no: number; baslik: string; tamam?: boolean; bag: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="kart p-5">
      <h3 className="flex items-center gap-3 text-orta">
        <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full text-govde font-extrabold ${tamam ? "bg-yesil-zemin text-yesil" : "bg-ana text-ana-metin"}`}>
          {tamam ? <Check className="size-[18px]" strokeWidth={3} /> : no}
        </span>
        {baslik}
        {tamam && <span className="sr-only"> (tamamlandı)</span>}
      </h3>
      <ul className="mt-4 space-y-4">{children}</ul>
      {!tamam && <div className="mt-5">{bag}</div>}
    </li>
  );
}

function Kalem({ ad, kod, tamam, children }: { ad: string; kod?: boolean; tamam: boolean; children: React.ReactNode }) {
  return (
    <li>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className={`font-bold ${kod ? "font-mono" : ""}`}>{ad}</span>
        {tamam && (
          <span className="flex items-center gap-1 text-kucuk font-semibold text-yesil">
            <Check aria-hidden className="size-4" strokeWidth={3} />
            Tamam
          </span>
        )}
      </p>
      {!tamam && <div className="mt-1 text-ikincil">{children}</div>}
    </li>
  );
}
