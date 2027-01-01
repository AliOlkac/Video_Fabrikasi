import { ArrowRight, Check, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { after } from "next/server";
import { Canli } from "@/bilesenler/canli";
import { DugmeBag } from "@/bilesenler/dugme";
import { PlatformIkonu } from "@/bilesenler/ikonlar";
import { KareTamamla } from "@/bilesenler/kare-tamamla";
import { OnayKarti } from "@/bilesenler/onay-karti";
import { Bolum, Kapak, PlatformDizisi, SayfaBasligi } from "@/bilesenler/parcalar";
import { YayinSatiri } from "@/bilesenler/yayin-satiri";
import { eksikKareler } from "@/lib/eksik-kareler";
import { masayiGetir, type Beklenen, type Masa } from "@/lib/masa";
import { denetle, oncekiYayinlar, type PaylasimTam } from "@/lib/paylasimlar";
import { PLATFORM_ADI, PLATFORMDA } from "@/lib/platformlar/tipler";
import { supur } from "@/lib/yayin/supur";
import { yoneticiGerekli } from "@/lib/yonetici";
import { gunAdi, okunakliZaman, saatte, yerelGun } from "@/lib/zaman";

/** Sayfada en çok bu kadar satır durur; gerisi için sayı yazar. */
const EN_COK_IS = 12;
const EN_COK_CALISMA = 8;

export default async function MasaSayfasi() {
  await yoneticiGerekli();
  const m = await masayiGetir();
  // Panel açıkken kontrol turu da ilerlesin; tur kendi kendini beş dakikada bire sınırlar.
  after(() => supur().catch((hata) => console.error("Kontrol turu çalışmadı:", hata)));

  const [ilk, ...diger] = m.onayBekleyen;
  const onceki = ilk ? (await oncekiYayinlar([ilk], m.dilim)).get(ilk.id) : undefined;
  const canli = m.akis.some((g) => g.ogeler.some((o) => ["yayinlaniyor", "sirada"].includes(o.paylasim.genel)));
  const kurulumda = !m.adimlar.hesap || !m.adimlar.claude || !m.adimlar.video;
  const calisilan = [...m.duzeltmede, ...m.taslaklar].slice(0, EN_COK_CALISMA);
  const dahaOnay = m.sayilar.onay - m.onayBekleyen.length;
  const dahaCalisma = m.sayilar.duzeltme + m.sayilar.taslak - calisilan.length;

  return (
    <>
      <Canli surekli={canli} />
      <KareTamamla videolar={eksikKareler(m.onayBekleyen.map((p) => p.video))} />
      <SayfaBasligi baslik={baslik(m)} alt={altYazi(m)} />

      {kurulumda && <Baslarken adimlar={m.adimlar} />}

      {ilk && (
        <section aria-label="Onayını bekleyenler">
          <OnayKarti key={`${ilk.id}:${ilk.surum}`} paylasim={ilk} denetim={denetle(ilk.video, ilk.hedefler)} onceki={onceki} dilim={m.dilim} simdi={m.simdi} />
          {diger.length > 0 && (
            <ul className="kart satirlar mt-3.5">
              {diger.map((p) => (
                <BekleyenSatiri key={p.id} paylasim={p} masa={m} />
              ))}
              {dahaOnay > 0 && <li className="px-4 py-3.5 text-ikincil sm:px-5">{dahaOnay} paylaşım daha onay bekliyor; bunları bitirdikçe burada görünür.</li>}
            </ul>
          )}
        </section>
      )}

      {/* Telefonda sıra: önce yapılacak işler, sonra yayın akışı. Geniş ekranda işler sağ sütuna geçer. */}
      <div className="mt-9 grid gap-x-[26px] gap-y-9 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:grid-rows-[auto_1fr]">
        {(m.beklenenler.length > 0 || !kurulumda) && (
          <Bolum className={`xl:col-start-2 xl:row-start-1 ${m.beklenenler.length ? "" : "max-xl:hidden"}`} baslik="Senden beklenenler">
            {m.beklenenler.length === 0 ? (
              <div className="kart flex items-center gap-3 p-5 text-ikincil">
                <Check aria-hidden className="size-6 shrink-0 text-yesil" strokeWidth={3} />
                {m.onayBekleyen.length > 0 ? "Onay dışında bekleyen bir işin yok." : "Şu an yapman gereken bir şey yok."}
              </div>
            ) : (
              <ul className="kart satirlar overflow-hidden">
                {m.beklenenler.slice(0, EN_COK_IS).map((b) => (
                  <BeklenenSatiri key={b.anahtar} beklenen={b} />
                ))}
                {m.beklenenler.length > EN_COK_IS && <li className="px-4 py-3.5 text-ikincil sm:px-5">{m.beklenenler.length - EN_COK_IS} iş daha var; bunları bitirdikçe burada görünür.</li>}
              </ul>
            )}
          </Bolum>
        )}

        <Bolum className="xl:col-start-1 xl:row-span-2 xl:row-start-1" baslik="Yayın akışı" sag={<Hepsi href="/paylasimlar" ad="Tümü" />}>
          {m.akis.length === 0 ? (
            <div className="kart p-6 text-ikincil">Önümüzdeki günlerde planlı yayın yok.</div>
          ) : (
            m.akis.slice(0, 3).map((g) => (
              <div key={g.gun} className="mb-4 last:mb-0">
                {(m.akis.length > 1 || g.gun !== yerelGun(m.simdi, m.dilim)) && <h3 className="mb-2 font-bold tracking-normal text-ikincil">{gunBasligi(g.bas, m)}</h3>}
                <ul className="kart satirlar overflow-hidden">
                  {g.ogeler.map((o) => (
                    <YayinSatiri key={o.paylasim.id} an={o.an} paylasim={o.paylasim} dilim={m.dilim} />
                  ))}
                </ul>
              </div>
            ))
          )}
        </Bolum>

        {calisilan.length > 0 && (
          <Bolum className="xl:col-start-2 xl:row-start-2" baslik="Üzerinde çalışılanlar" alt="Düzeltme istediklerin ve taslaklar.">
            <ul className="kart satirlar overflow-hidden">
              {calisilan.map((p) => (
                <li key={p.id}>
                  <Link href={`/paylasimlar/${p.id}`} className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-yuzey-2 sm:px-5">
                    <Kapak video={p.video} renk={p.marka?.renk} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-bold break-words">{p.ad}</span>
                      <span className="line-clamp-2 text-kucuk text-ikincil">{p.durum === "taslak" ? "Taslak" : p.yoneticiNotu ? `Notun: ${p.yoneticiNotu}` : "Yayını durdurdun"}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-ikincil" />
                  </Link>
                </li>
              ))}
              {dahaCalisma > 0 && <li className="px-4 py-3.5 text-ikincil sm:px-5">{dahaCalisma} paylaşım daha var.</li>}
            </ul>
          </Bolum>
        )}
      </div>
    </>
  );
}

function baslik(m: Masa): string {
  const n = m.sayilar.onay;
  if (n > 0) return `${n} paylaşım onayını bekliyor`;
  if (!m.adimlar.hesap) return "Hoş geldin";
  if (m.beklenenler.length > 0) return m.beklenenler.length === 1 ? "Senden beklenen 1 iş var" : `Senden beklenen ${m.beklenenler.length} iş var`;
  return "Her şey yolunda";
}

function altYazi(m: Masa): string {
  const gun = gunAdi(m.simdi, m.dilim);
  const { adet, siradaki } = m.bugun;
  if (adet === 0) return `${gun} · Bugün yayın yok.`;
  if (!siradaki) return `${gun} · Bugün ${adet} yayın vardı.`;
  return `${gun} · Bugün ${adet} yayın var, sıradaki ${saatte(siradaki, m.dilim)}.`;
}

function gunBasligi(bas: Date, m: Masa): string {
  const [ilk] = okunakliZaman(bas, m.dilim, m.simdi).split(" ");
  return ilk === "Bugün" || ilk === "Yarın" ? `${ilk}, ${gunAdi(bas, m.dilim)}` : gunAdi(bas, m.dilim);
}

function Hepsi({ href, ad }: { href: string; ad: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ikincil hover:text-metin">
      {ad}
      <ArrowRight aria-hidden className="size-[18px]" />
    </Link>
  );
}

function BekleyenSatiri({ paylasim: p, masa: m }: { paylasim: PaylasimTam; masa: Masa }) {
  return (
    <li className="flex items-center gap-4 p-4 sm:px-5">
      <Kapak video={p.video} renk={p.marka?.renk} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-bold break-words">{p.ad}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-kucuk text-ikincil">
          <PlatformDizisi platformlar={p.hedefler.map((h) => h.platform)} boyut={22} />
          {p.zaman ? okunakliZaman(p.zaman, m.dilim, m.simdi) : "Onaylayınca hemen"}
        </div>
      </div>
      <DugmeBag href={`/paylasimlar/${p.id}`} tur="cerceve" kucuk aria-label={`İncele: ${p.ad}`}>
        İncele
      </DugmeBag>
    </li>
  );
}

function BeklenenSatiri({ beklenen: b }: { beklenen: Beklenen }) {
  let href: string;
  let baslikYazi: string;
  let metin: string;
  let simge = <CircleAlert aria-hidden className="mt-0.5 size-[26px] shrink-0 text-kehribar" />;
  if (b.tur === "hedef") {
    const h = b.hedef;
    const ad = h.hesap.kullaniciAdi ?? h.hesap.ad;
    href = `/paylasimlar/${b.paylasim.id}#${h.id}`;
    simge = <PlatformIkonu platform={h.platform} />;
    baslikYazi = {
      hata: `${PLATFORM_ADI[h.platform]}'a çıkmadı`,
      belirsiz: "Yayınlandı mı, kontrol et",
      elle_bekliyor: `${ad} hesabında paylaş`,
      gelen_kutusunda: "TikTok gelen kutunda bekliyor",
      bekliyor: "",
      yayinlaniyor: "",
      yayinda: `${PLATFORMDA[h.platform]} yayınlandı, bir uyarı var`,
      iptal: "",
    }[h.durum];
    metin = [b.paylasim.ad, h.durum === "yayinda" ? h.uyari : h.durum === "hata" || h.durum === "belirsiz" ? h.hata : null].filter(Boolean).join(". ");
  } else if (b.tur === "hesap") {
    href = `/hesaplar/${b.hesap.id}`;
    simge = <PlatformIkonu platform={b.hesap.platform} />;
    baslikYazi = `${b.hesap.kullaniciAdi ?? b.hesap.ad} yeniden bağlanmalı`;
    metin = b.hesap.durumNotu ?? "Hesabın izni düşmüş.";
  } else {
    href = b.href;
    baslikYazi = b.baslik;
    metin = b.metin;
  }
  return (
    <li>
      <Link href={href} className="flex items-start gap-3.5 px-4 py-4 hover:bg-yuzey-2 sm:px-5">
        {simge}
        <span className="min-w-0 flex-1">
          <span className="block font-bold break-words">{baslikYazi}</span>
          <span className="line-clamp-3 text-kucuk text-ikincil">{metin}</span>
        </span>
        <ChevronRight aria-hidden className="mt-1 size-5 shrink-0 text-ikincil" />
      </Link>
    </li>
  );
}

function Baslarken({ adimlar }: { adimlar: Masa["adimlar"] }) {
  const liste = [
    { tamam: adimlar.hesap, ad: "İlk hesabını ekle", metin: "TikTok bir dakika sürer. YouTube ve Instagram için rehber seni adım adım götürür.", href: "/hesaplar", dugme: "Hesap ekle" },
    { tamam: adimlar.claude, ad: "Claude'u bağla", metin: "Paneli Claude'a tek adresle tanıt. Metinleri ve planı o hazırlasın.", href: "/claude", dugme: "Claude'u bağla" },
    { tamam: adimlar.video, ad: "İlk videonu ekle", metin: "Buradan yükle ya da Claude'a videonun adresini ver.", href: "/videolar", dugme: "Video yükle" },
  ];
  const siradaki = liste.findIndex((a) => !a.tamam);
  return (
    <section className="kart mb-8 p-5 sm:p-7">
      <h2 className="text-bolum">Üç adımda hazırsın</h2>
      <ol className="mt-4 space-y-1">
        {liste.map((a, i) => (
          <li key={a.ad} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
            <span
              aria-hidden
              className={`grid size-10 shrink-0 place-items-center rounded-full font-extrabold ${a.tamam ? "bg-yesil-zemin text-yesil" : i === siradaki ? "bg-sari text-murekkep" : "bg-yuzey-2 text-ikincil ring-1 ring-cizgi ring-inset"}`}
            >
              {a.tamam ? <Check className="size-5" strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1 basis-[220px]">
              <p className="font-bold">
                {a.ad}
                {a.tamam && <span className="sr-only"> (tamamlandı)</span>}
              </p>
              <p className="text-kucuk text-ikincil">{a.metin}</p>
            </div>
            {!a.tamam && (
              <DugmeBag href={a.href} tur={i === siradaki ? "ana" : "yumusak"} kucuk>
                {a.dugme}
              </DugmeBag>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
