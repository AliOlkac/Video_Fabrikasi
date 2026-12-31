import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Canli } from "@/bilesenler/canli";
import { DugmeBag, dugmeSinifi } from "@/bilesenler/dugme";
import { KareTamamla } from "@/bilesenler/kare-tamamla";
import { BosDurum, Hap, Kapak, SayfaBasligi, Uyari, type Ton } from "@/bilesenler/parcalar";
import { Sayfalar, Suzgec } from "@/bilesenler/suzgec";
import { VideoYukle } from "@/bilesenler/yukleme";
import { EN_BUYUK_DEPO, MB } from "@/lib/depo";
import type { Video } from "@/lib/db/sema";
import { eksikKareler } from "@/lib/eksik-kareler";
import { markalariGetir } from "@/lib/markalar";
import { depoBagli } from "@/lib/ortam";
import { bekleyenYuklemeleriTamamla, depoKullanimi, videoKullanimlari, videolariGetir, type VideoKullanimi } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { sureMetni } from "@/lib/zaman";

export const metadata: Metadata = { title: "Videolar" };

const SAYFA_BOYU = 24;

export default async function Videolar({ searchParams }: { searchParams: Promise<{ ara?: string; marka?: string; sayfa?: string }> }) {
  await yoneticiGerekli();
  const q = await searchParams;
  const ara = (q.ara ?? "").trim().slice(0, 80);
  const sayfa = Math.max(1, Math.min(1000, Number(q.sayfa) || 1));
  const bagli = depoBagli();
  if (bagli) await bekleyenYuklemeleriTamamla({ kim: "sistem" });
  const markalar = await markalariGetir();
  const markaId = markalar.some((m) => m.id === q.marka) ? q.marka : undefined;
  const [{ videolar, toplam }, depo] = await Promise.all([videolariGetir({ ara, markaId, sinir: SAYFA_BOYU, atla: (sayfa - 1) * SAYFA_BOYU }), depoKullanimi()]);
  const kullanim = await videoKullanimlari(videolar.map((v) => v.id));

  const bag = (y: { marka?: string; sayfa?: number }) => {
    const u = new URLSearchParams();
    if (ara) u.set("ara", ara);
    if (y.marka) u.set("marka", y.marka);
    if (y.sayfa && y.sayfa > 1) u.set("sayfa", String(y.sayfa));
    return `/videolar${u.size ? `?${u}` : ""}`;
  };
  const suzulu = Boolean(ara || markaId);
  const doluluk = depo.bayt / EN_BUYUK_DEPO;

  return (
    <>
      <Canli surekli={false} />
      <KareTamamla videolar={eksikKareler(videolar)} />
      <SayfaBasligi baslik="Videolar" alt={depo.adet > 0 ? `Depoda ${depo.adet} video, ${boyutMetni(depo.bayt)}. Ücretsiz planda 1 GB yer var.` : "Paylaşacağın videolar burada durur."}>
        {bagli && (toplam > 0 || suzulu) && <VideoYukle markaId={markaId} />}
      </SayfaBasligi>

      {!bagli && (
        <Uyari ton="uyari" baslik="Video deposu bağlı değil">
          Video yükleyebilmek için Vercel&apos;de bir Blob deposu açman gerekiyor.{" "}
          <Link href="/kurulum" className="bag">
            Nasıl yapılacağını göster
          </Link>
        </Uyari>
      )}
      {doluluk > 0.8 && (
        <div className="mb-6">
          <Uyari ton="uyari" baslik="Depo dolmak üzere">
            Dolarsa Vercel depoyu 30 gün kapatabilir. Yayınlanmış videoları sil ya da{" "}
            <Link href="/ayarlar#depo" className="bag">
              kendiliğinden silinmesini aç
            </Link>
            .
          </Uyari>
        </div>
      )}

      {(toplam > 0 || suzulu) && (
        <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <form role="search" className="flex min-w-[240px] flex-1 gap-2 sm:max-w-[380px]">
            <label htmlFor="ara" className="sr-only">
              Video ara
            </label>
            <input id="ara" name="ara" type="search" defaultValue={ara} key={ara} placeholder="Video ara" className="alan" />
            {markaId && <input type="hidden" name="marka" value={markaId} />}
            <button type="submit" aria-label="Ara" className={dugmeSinifi("cerceve", false, "w-[50px] shrink-0 px-0!")}>
              <Search aria-hidden className="size-5" />
            </button>
          </form>
          {markalar.length > 1 && (
            <Suzgec
              ad="Marka"
              secenekler={[{ href: bag({}), ad: "Bütün markalar", secili: !markaId }, ...markalar.map((m) => ({ href: bag({ marka: m.id }), ad: m.ad, renk: m.renk, secili: markaId === m.id }))]}
            />
          )}
        </div>
      )}

      {toplam === 0 && !suzulu && bagli && <VideoYukle genis />}
      {toplam === 0 && suzulu && (
        <BosDurum
          baslik="Eşleşen video yok"
          eylem={
            <DugmeBag href="/videolar" tur="cerceve">
              Bütün videoları göster
            </DugmeBag>
          }
        >
          {ara ? `"${ara}" adında ya da notlarında geçen bir video bulunamadı.` : "Bu markaya bağlı video yok."}
        </BosDurum>
      )}

      {videolar.length > 0 && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
          {videolar.map((v) => (
            <li key={v.id}>
              <Link href={`/videolar/${v.id}`} className="group block rounded-kart">
                <Kapak
                  video={v}
                  renk={markalar.find((m) => m.id === v.markaId)?.renk}
                  className={`aspect-[9/16] w-full rounded-[16px] transition-transform group-hover:scale-[1.012] ${v.durum === "temizlendi" ? "opacity-55" : ""}`}
                />
                <span className="mt-3 line-clamp-2 block leading-snug font-bold">{v.ad}</span>
                <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <VideoHapi video={v} kullanim={kullanim[v.id]} />
                  <span className="text-kucuk text-ikincil">{sureMetni(v.sureSn)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Sayfalar onceki={sayfa > 1 ? bag({ marka: markaId, sayfa: sayfa - 1 }) : undefined} sonraki={sayfa * SAYFA_BOYU < toplam ? bag({ marka: markaId, sayfa: sayfa + 1 }) : undefined} />
    </>
  );
}

function VideoHapi({ video: v, kullanim: k }: { video: Video; kullanim?: VideoKullanimi }) {
  const [ton, ad]: [Ton, string] =
    v.durum === "yukleniyor"
      ? ["mavi", "Yükleniyor"]
      : v.durum === "hata"
        ? ["kirmizi", "Kullanılamıyor"]
        : k?.onayda
          ? ["kehribar", "Onayını bekliyor"]
          : k?.planli
            ? ["mavi", "Planlı"]
            : k?.yayinda
              ? ["yesil", "Yayında"]
              : ["gri", "Paylaşılmadı"];
  return <Hap ton={ton}>{ad}</Hap>;
}

function boyutMetni(bayt: number): string {
  return bayt >= 1000 * MB ? `${(bayt / (1024 * MB)).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} GB` : `${Math.max(1, Math.round(bayt / MB))} MB`;
}
