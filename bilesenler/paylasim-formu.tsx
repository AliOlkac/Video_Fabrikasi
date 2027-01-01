"use client";

import { CopyCheck, Link2Off, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { paylasimKaydet } from "@/app/(panel)/paylasimlar/eylemler";
import type { PaylasimFormuVerisi } from "@/lib/girdi";
import { etiketleriAyir, etiketleriDuzenle, METIN_SINIRI, metinSorunlari, metniDuzenle, tamMetin, youtubeEtiketUzunlugu, type Sorun } from "@/lib/metin";
import type { FormBilgisi, FormHesabi, HedefTaslagi } from "@/lib/paylasim-formu";
import { TIKTOK_GIZLILIKLERI, YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "@/lib/platformlar/secenekler";
import { PLATFORM_ADI, type HedefAyarlari, type Platform } from "@/lib/platformlar/tipler";
import { videoSorunlari } from "@/lib/platformlar/video-kurallari";
import { Dugme } from "./dugme";
import { EylemFormu, GonderDugmesi } from "./eylem-formu";
import { PlatformIkonu } from "./ikonlar";
import { Etiket, HesapAdi } from "./parcalar";
import { useKapanmaUyarisi } from "./kapanma-uyarisi";
import { SecimKutusu } from "./secim";
import { SimdiOzeti } from "./simdi-yayinla";

/**
 * Yeni paylaşım ve düzenleme aynı formdur. Kaydedilince sıfırlanır; geri dönülünce
 * eski yazılar kalmaz. Sen yazarken paylaşım değişirse yazdıkların silinmez, ne
 * yapılacağı sorulur; yazılmış bir şey yoksa yeni hâli kendiliğinden açılır.
 */
export function PaylasimFormu({ bilgi }: { bilgi: FormBilgisi }) {
  const [temel, setTemel] = useState(bilgi);
  const [tur, setTur] = useState(0);
  const [degisti, setDegisti] = useState(false);
  const yenile = () => {
    setTemel(bilgi);
    setDegisti(false);
    setTur(tur + 1);
  };
  if (temel.surum !== bilgi.surum && !degisti) yenile();
  return <Form key={tur} bilgi={bilgi} temel={temel} temeliDegistir={setTemel} degisti={degisti} setDegisti={setDegisti} sifirla={yenile} />;
}

const bayt = (s: string) => new TextEncoder().encode(s).byteLength;
const ayni = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** YouTube'un boşluklu arama etiketleri diğer yerlerde bitişik # etiketine döner. */
function etiketleriTasi(kaynak: Platform, hedef: Platform, metin: string): string {
  if ((kaynak === "youtube") === (hedef === "youtube")) return metin;
  if (hedef === "youtube") return etiketleriAyir(kaynak, metin).join(", ");
  return etiketleriDuzenle(hedef, etiketleriAyir("youtube", metin))
    .slice(0, METIN_SINIRI[hedef].etiketAdedi)
    .map((e) => `#${e}`)
    .join(" ");
}

type FormOzelligi = {
  /** Paylaşımın şu anki hâli */
  bilgi: FormBilgisi;
  /** Yazmaya başlanan hâli; sürümü şu ankinden farklıysa paylaşım arada değişmiştir. */
  temel: FormBilgisi;
  temeliDegistir: (b: FormBilgisi) => void;
  degisti: boolean;
  setDegisti: (d: boolean) => void;
  sifirla: () => void;
};

function Form({ bilgi: b, temel, temeliDegistir, degisti, setDegisti, sifirla }: FormOzelligi) {
  const [secili, setSecili] = useState<string[]>(b.secili);
  const [yazilan, setMetinler] = useState(b.metinler);
  const [hemen, setHemen] = useState(b.zaman === "");
  const [zaman, setZaman] = useState(b.zaman);
  const [yapayZeka, setYapayZeka] = useState(b.yapayZeka);
  const [denendi, setDenendi] = useState(false);
  const [geriAl, setGeriAl] = useState<{ kaynak: string; metinler: Record<string, HedefTaslagi> } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const soru = useRef<HTMLDialogElement>(null);
  const vazgec = useRef<HTMLButtonElement>(null);
  const kimlik = useId();
  // Form açıkken yeni bağlanan hesabın metni henüz yazılanlar arasında yoktur.
  const metinler = useMemo(() => ({ ...b.metinler, ...yazilan }), [b.metinler, yazilan]);
  const eskidi = temel.surum !== b.surum;

  useLayoutEffect(() => {
    const pencere = soru.current;
    return () => pencere?.close();
  }, []);

  useKapanmaUyarisi(degisti);

  const secilenler = b.hesaplar.filter((h) => secili.includes(h.id));
  const sorunlar = useMemo(() => {
    const s: Record<string, Sorun[]> = {};
    for (const h of b.hesaplar) {
      const m = metinler[h.id]!;
      const duz = metniDuzenle(h.platform, { baslik: m.baslik, aciklama: m.aciklama, etiketler: etiketleriAyir(h.platform, m.etiketler) });
      s[h.id] = [...metinSorunlari(h.platform, duz), ...videoSorunlari(h.platform, b.video, { baglantiTuru: h.elle ? "elle" : "api", bilgi: h.bilgi })];
      if (h.platform === "tiktok" && h.dogrudanOlur && m.ayarlar.mod === "dogrudan" && !m.ayarlar.gizlilik) s[h.id]!.push({ tur: "hata", mesaj: "TikTok'ta kimlerin göreceğini seç." });
    }
    return s;
  }, [b, metinler]);
  const onayli = b.durum === "onaylandi";
  const kaydet = b.durum === "yeni" || b.durum === "taslak" ? { is: "taslak", ad: "Taslak olarak kaydet", kisa: "Taslak" } : { is: "kaydet", ad: "Onaylamadan kaydet", kisa: "Kaydet" };
  // Yayını başlamış bir paylaşımda eski saat olduğu gibi kalabilir; yalnızca metin düzeltiliyordur.
  const gecmis = zaman < b.enErken && !(onayli && zaman === b.zaman);
  const zamanSorunu = hemen ? null : !zaman ? "Bir gün ve saat seç." : gecmis ? "Bu saat geçmişte kaldı. İleri bir saat seç." : null;
  const hesapSorunu = secilenler.length === 0 && b.kapanan.length === 0 ? "En az bir hesap seç." : null;
  const hataVar = Boolean(hesapSorunu || zamanSorunu || secilenler.some((h) => sorunlar[h.id]!.some((x) => x.tur === "hata")));

  const degistir = (id: string, y: Partial<HedefTaslagi>) => {
    setDegisti(true);
    setGeriAl(null);
    setMetinler({ ...metinler, [id]: { ...metinler[id]!, ...y } });
  };
  const ayarla = (id: string, y: HedefAyarlari) => degistir(id, { ayarlar: { ...metinler[id]!.ayarlar, ...y } });
  const uygula = (kaynak: FormHesabi) => {
    setGeriAl({ kaynak: kaynak.id, metinler });
    setDegisti(true);
    const k = metinler[kaynak.id]!;
    const yeni = { ...metinler };
    for (const h of secilenler) {
      if (h.id !== kaynak.id) yeni[h.id] = { ...yeni[h.id]!, aciklama: k.aciklama, etiketler: etiketleriTasi(kaynak.platform, h.platform, k.etiketler) };
    }
    setMetinler(yeni);
  };
  /** Arada değişen paylaşımla birleştirir: dokunduğun yerler kalır, gerisi yeni hâline geçer. */
  const birlestir = () => {
    setGeriAl(null);
    setMetinler(Object.fromEntries(Object.entries(b.metinler).map(([id, y]) => [id, ayni(metinler[id], temel.metinler[id]) ? y : metinler[id]!])));
    setSecili(ayni(secili, temel.secili) ? b.secili : secili.filter((id) => b.hesaplar.some((h) => h.id === id)));
    if (hemen === (temel.zaman === "") && zaman === temel.zaman) {
      setHemen(b.zaman === "");
      setZaman(b.zaman);
    }
    if (yapayZeka === temel.yapayZeka) setYapayZeka(b.yapayZeka);
    temeliDegistir(b);
  };

  const veri: PaylasimFormuVerisi = {
    id: b.id,
    surum: temel.surum,
    videoId: b.video.id,
    zaman: hemen ? "" : zaman,
    hedefler: secilenler.map((h) => {
      const m = metinler[h.id]!;
      return { hesapId: h.id, baslik: m.baslik, aciklama: m.aciklama, etiketler: etiketleriAyir(h.platform, m.etiketler), ayarlar: { ...m.ayarlar, yapayZeka } };
    }),
    // Bu hesaplar "burada yayınlandı" uyarısı görülerek bilerek seçildi.
    tekrarIzni: secilenler.some((h) => h.onceki),
    yerine: b.yerine,
  };

  const gruplar = [
    ...b.markalar.map((m) => ({ ...m, hesaplar: b.hesaplar.filter((h) => h.markaId === m.id) })),
    { id: "", ad: b.markalar.length ? "Markasız" : "Hesaplar", renk: "", hesaplar: b.hesaplar.filter((h) => !h.markaId) },
  ].filter((g) => g.hesaplar.length);

  return (
    <EylemFormu
      eylem={paylasimKaydet}
      gizli={{ veri: JSON.stringify(veri) }}
      bitince={sifirla}
      noValidate
      onSubmitCapture={(e) => {
        const dugme = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const dur = () => {
          e.preventDefault();
          e.stopPropagation();
        };
        if (eskidi) return dur();
        if (dugme?.value === "taslak" ? hesapSorunu || zamanSorunu : hataVar) {
          dur();
          setDenendi(true);
          requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[data-sorun]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
        } else if (dugme?.value === "onayla" && hemen && !dugme.dataset.emin) {
          dur();
          soru.current?.showModal();
          vazgec.current?.focus();
        } else soru.current?.close();
      }}
    >
      <div ref={formRef} className="space-y-10">
        <section aria-labelledby={`${kimlik}-h`}>
          <h2 id={`${kimlik}-h`} className="mb-3 text-bolum">
            Hangi hesaplarda?
          </h2>
          {gruplar.length === 0 && (
            <p className="kart p-5">
              Henüz bağlı hesabın yok.{" "}
              <Link href="/hesaplar" className="bag">
                Hesap ekle
              </Link>
            </p>
          )}
          <div className="space-y-5">
            {gruplar.map((g) => {
              const secilebilir = g.hesaplar.filter((h) => !h.engel);
              const hepsi = secilebilir.length > 0 && secilebilir.every((h) => secili.includes(h.id));
              return (
                <fieldset key={g.id}>
                  <legend className="mb-2 flex w-full items-center gap-2.5 font-bold">
                    {g.renk && <span aria-hidden className="size-3 rounded-full" style={{ background: g.renk }} />}
                    {g.ad}
                    {secilebilir.length > 1 && (
                      <button
                        type="button"
                        className="ml-auto min-h-11 rounded-alan px-2 text-kucuk font-semibold text-ikincil underline underline-offset-4 hover:text-metin"
                        onClick={() => {
                          setDegisti(true);
                          setSecili((s) => (hepsi ? s.filter((x) => !secilebilir.some((h) => h.id === x)) : [...new Set([...s, ...secilebilir.map((h) => h.id)])]));
                        }}
                      >
                        {hepsi ? "Hiçbirini seçme" : "Hepsini seç"}
                      </button>
                    )}
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {g.hesaplar.map((h) => (
                      <HesapSecimi
                        key={h.id}
                        hesap={h}
                        secili={secili.includes(h.id)}
                        degis={(acik) => {
                          setDegisti(true);
                          setSecili((s) => (acik ? [...s, h.id] : s.filter((x) => x !== h.id)));
                        }}
                      />
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
          {b.kapanan.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-ikincil">
              <span className="text-kucuk">Bu hesaplar artık değişmez:</span>
              {b.kapanan.map((h) => (
                <HesapAdi key={h.id} hesap={h} boyut={22} />
              ))}
            </div>
          )}
          {denendi && hesapSorunu && <SorunSatiri sorun={{ tur: "hata", mesaj: hesapSorunu }} />}
        </section>

        {secilenler.length > 0 && (
          <section aria-labelledby={`${kimlik}-m`}>
            <h2 id={`${kimlik}-m`} className="mb-3 text-bolum">
              Metinler
            </h2>
            <div className="space-y-4">
              {secilenler.map((h) => (
                <MetinKarti
                  key={h.id}
                  hesap={h}
                  metin={metinler[h.id]!}
                  sorunlar={sorunlar[h.id]!}
                  denendi={denendi}
                  degistir={(y) => degistir(h.id, y)}
                  ayarla={(y) => ayarla(h.id, y)}
                  uygula={secilenler.length > 1 ? () => uygula(h) : undefined}
                  geriAl={
                    geriAl?.kaynak === h.id
                      ? () => {
                          setMetinler(geriAl.metinler);
                          setGeriAl(null);
                        }
                      : undefined
                  }
                />
              ))}
            </div>
            <div className="kart mt-4 p-5 sm:p-6">
              <SecimKutusu
                checked={yapayZeka}
                onChange={(e) => {
                  setDegisti(true);
                  setYapayZeka(e.target.checked);
                }}
                yardim="Gerçekçi görünen insan, yer ya da olaylar varsa işaretle. Platformlar bunu izleyiciye etiketle gösterir; etiketsiz bırakılan gerçekçi videolar öne çıkarılmayabilir."
              >
                Videoda yapay zekâ ile üretilmiş gerçekçi görüntü ya da ses var
              </SecimKutusu>
            </div>
          </section>
        )}

        <fieldset>
          <legend className="mb-3 text-bolum font-extrabold tracking-[-0.014em]">Ne zaman?</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <ZamanSecimi secili={hemen} sec={() => (setHemen(true), setDegisti(true))} ad="Onaylanınca hemen" aciklama="Onayladığın an yüklenmeye başlar." grup={kimlik} />
            <ZamanSecimi secili={!hemen} sec={() => (setHemen(false), setDegisti(true))} ad="Belirli bir saatte" aciklama="Saati gelince kendiliğinden yayınlanır." grup={kimlik} />
          </div>
          {!hemen && (
            <div className="kart mt-3 p-5 sm:p-6">
              <Etiket id={`${kimlik}-zaman`}>Gün ve saat</Etiket>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  id={`${kimlik}-zaman`}
                  type="datetime-local"
                  className="alan w-auto min-w-[240px]"
                  value={zaman}
                  min={b.enErken}
                  max={b.enGec}
                  aria-invalid={Boolean(zamanSorunu && (denendi || zaman))}
                  onChange={(e) => {
                    setDegisti(true);
                    setZaman(e.target.value);
                  }}
                />
                {b.hizliSaatler.map((s) => (
                  <Dugme
                    key={s.deger}
                    tur={zaman === s.deger ? "ana" : "yumusak"}
                    kucuk
                    aria-pressed={zaman === s.deger}
                    onClick={() => {
                      setDegisti(true);
                      setZaman(s.deger);
                    }}
                  >
                    {s.ad}
                  </Dugme>
                ))}
              </div>
              {zamanSorunu && (denendi || zaman) && <SorunSatiri sorun={{ tur: "hata", mesaj: zamanSorunu }} />}
            </div>
          )}
        </fieldset>
      </div>

      {/* Telefonda alt menünün hemen üstünde durur. */}
      <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom))] z-30 mt-8 rounded-kart border border-cizgi bg-yuzey p-2.5 shadow-[0_8px_30px_rgb(0_0_0/0.13)] sm:p-3.5 lg:bottom-5">
        {eskidi ? (
          <div role="alert" className="p-1.5">
            <p className="flex gap-2.5 font-bold">
              <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-kehribar" />
              Sen yazarken bu paylaşım değişti
            </p>
            <p className="mt-1 text-kucuk text-ikincil">Yazdıkların duruyor. Devam edersen dokunduğun yerler kalır, gerisi yeni hâline geçer.</p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <Dugme kucuk onClick={birlestir}>
                Yazdıklarımla devam et
              </Dugme>
              <Dugme kucuk tur="cerceve" onClick={sifirla}>
                Yeni hâlini aç
              </Dugme>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-2.5">
            {onayli ? (
              <GonderDugmesi name="is" value="kaydet" bekleyen="Kaydediliyor" className="max-sm:flex-1">
                Değişiklikleri kaydet
              </GonderDugmesi>
            ) : (
              <>
                <GonderDugmesi name="is" value="onayla" bekleyen="Onaylanıyor" className="max-sm:flex-1 max-sm:px-3">
                  {hemen ? "Onayla, şimdi yayınla" : "Onayla ve planla"}
                </GonderDugmesi>
                <GonderDugmesi name="is" value={kaydet.is} tur="cerceve" bekleyen="Kaydediliyor" aria-label={kaydet.ad} className="max-sm:px-3.5">
                  <span className="sm:hidden">{kaydet.kisa}</span>
                  <span className="max-sm:hidden">{kaydet.ad}</span>
                </GonderDugmesi>
              </>
            )}
            <p className="min-w-0 text-kucuk text-ikincil max-sm:hidden">
              {denendi && hataVar ? (
                <span className="font-semibold text-kirmizi">Önce kırmızıyla yazan yerleri düzelt.</span>
              ) : onayli ? (
                "Verdiğin onay geçerli kalır."
              ) : secilenler.length ? (
                `${secilenler.length} hesap seçili`
              ) : (
                "Henüz hesap seçmedin"
              )}
            </p>
          </div>
        )}
      </div>

      <dialog
        ref={soru}
        aria-labelledby={`${kimlik}-soru`}
        onClick={(e) => e.target === soru.current && soru.current?.close()}
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-buyuk border border-cizgi bg-yuzey p-0 text-metin backdrop:bg-[rgb(8_10_13/0.62)] open:belir"
      >
        <div className="p-6 sm:p-7">
          <h2 id={`${kimlik}-soru`} className="text-bolum">
            Şimdi yayınlansın mı?
          </h2>
          <div className="mt-2 text-ikincil">
            <SimdiOzeti yerler={secilenler.map((h) => ({ id: h.id, hesap: h, elle: h.elle, metinsiz: !metinler[h.id]!.aciklama.trim() && !metinler[h.id]!.etiketler.trim() }))} />
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <GonderDugmesi name="is" value="onayla" data-emin="1">
              Evet, şimdi yayınla
            </GonderDugmesi>
            <Dugme ref={vazgec} tur="yumusak" onClick={() => soru.current?.close()}>
              Vazgeç
            </Dugme>
          </div>
        </div>
      </dialog>
    </EylemFormu>
  );
}

function HesapSecimi({ hesap: h, secili, degis }: { hesap: FormHesabi; secili: boolean; degis: (acik: boolean) => void }) {
  const altyazi = h.engel ?? h.onceki ?? (h.elle ? "Saati gelince sen paylaşırsın" : null);
  return (
    <label
      className={`flex min-h-[60px] items-center gap-3 rounded-alan border-2 bg-yuzey px-3.5 py-2.5 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--odak)] ${
        h.engel ? "border-cizgi" : secili ? "cursor-pointer border-ana" : "cursor-pointer border-cizgi hover:border-cizgi-koyu"
      }`}
    >
      <input
        type="checkbox"
        checked={secili}
        disabled={Boolean(h.engel)}
        onChange={(e) => degis(e.target.checked)}
        className="size-[22px] shrink-0 accent-[var(--ana)] outline-none disabled:opacity-50"
      />
      <span className={h.engel ? "opacity-50" : ""}>
        <PlatformIkonu platform={h.platform} boyut={30} />
      </span>
      <span className="min-w-0">
        <span className="sr-only">{PLATFORM_ADI[h.platform]}: </span>
        <span className="block truncate font-bold">{h.kullaniciAdi ?? h.ad}</span>
        {altyazi && (
          <span className={`flex items-center gap-1.5 text-kucuk ${h.onceki && !h.engel ? "text-kehribar" : "text-ikincil"}`}>
            {h.engel && <Link2Off aria-hidden className="size-4 shrink-0" />}
            {altyazi}
          </span>
        )}
      </span>
    </label>
  );
}

function ZamanSecimi(p: { secili: boolean; sec: () => void; ad: string; aciklama: string; grup: string }) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-alan border-2 bg-yuzey p-4 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--odak)] ${p.secili ? "border-ana" : "border-cizgi hover:border-cizgi-koyu"}`}
    >
      <input type="radio" name={`${p.grup}-ne-zaman`} checked={p.secili} onChange={p.sec} className="mt-0.5 size-[22px] shrink-0 accent-[var(--ana)] outline-none" />
      <span>
        <span className="block font-bold">{p.ad}</span>
        <span className="block text-kucuk text-ikincil">{p.aciklama}</span>
      </span>
    </label>
  );
}

function SorunSatiri({ sorun, id }: { sorun: Sorun; id?: string }) {
  const hata = sorun.tur === "hata";
  return (
    <p id={id} data-sorun={hata ? "" : undefined} className={`mt-2 text-kucuk font-semibold ${hata ? "text-kirmizi" : "text-kehribar"}`}>
      {sorun.mesaj}
    </p>
  );
}

function Sayac({ sayi, sinir, birim }: { sayi: number; sinir: number; birim?: string }) {
  return (
    <span className={`text-kucuk tabular-nums ${sayi > sinir ? "font-bold text-kirmizi" : "text-ikincil"}`}>
      {sayi.toLocaleString("tr-TR")} / {sinir.toLocaleString("tr-TR")}
      {birim ? ` ${birim}` : ""}
    </span>
  );
}

type KartOzelligi = {
  hesap: FormHesabi;
  metin: HedefTaslagi;
  sorunlar: Sorun[];
  denendi: boolean;
  degistir: (y: Partial<HedefTaslagi>) => void;
  ayarla: (y: HedefAyarlari) => void;
  uygula?: () => void;
  geriAl?: () => void;
};

function MetinKarti({ hesap: h, metin: m, sorunlar, denendi, degistir, ayarla, uygula, geriAl }: KartOzelligi) {
  const id = useId();
  const yt = h.platform === "youtube";
  const sinir = METIN_SINIRI[h.platform];
  const etiketler = etiketleriAyir(h.platform, m.etiketler);
  const tam = tamMetin(h.platform, { ...m, etiketler });
  // Boş başlık gibi eksikler, yönetici göndermeyi denemeden kırmızı yazılmaz.
  const gosterilen = sorunlar.filter((s) => denendi || !(s.tur === "hata" && /gerekli/.test(s.mesaj)));
  /** Sorun, ait olduğu alanın altında yazar ve ekran okuyucuda o alana bağlanır. */
  const alani = (alan: NonNullable<Sorun["alan"]>, ek = "") => {
    const liste = gosterilen.filter((s) => s.alan === alan);
    return {
      ozellik: {
        "aria-invalid": liste.some((s) => s.tur === "hata") || undefined,
        "aria-describedby": [ek, ...liste.map((_, i) => `${id}-${alan}-${i}`)].filter(Boolean).join(" ") || undefined,
      },
      satirlar: liste.map((s, i) => <SorunSatiri key={s.mesaj} id={`${id}-${alan}-${i}`} sorun={s} />),
    };
  };
  const [baslik, aciklama, etiket] = [alani("baslik"), alani("aciklama"), alani("etiketler", `${id}-e-yardim`)];
  return (
    <article className="kart p-5 sm:p-6" aria-label={`${PLATFORM_ADI[h.platform]}: ${h.kullaniciAdi ?? h.ad}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <HesapAdi hesap={h} boyut={30} />
        {geriAl ? (
          <Dugme tur="yumusak" kucuk onClick={geriAl}>
            <Undo2 aria-hidden className="size-[18px]" />
            Geri al
          </Dugme>
        ) : (
          uygula && (
            <Dugme tur="yumusak" kucuk onClick={uygula} disabled={!m.aciklama.trim() && !etiketler.length}>
              <CopyCheck aria-hidden className="size-[18px]" />
              Diğer hesaplara da uygula
            </Dugme>
          )
        )}
      </div>
      <div className="space-y-5">
        {gosterilen.some((s) => !s.alan) && (
          <div className="-mt-2">
            {gosterilen
              .filter((s) => !s.alan)
              .map((s) => (
                <SorunSatiri key={s.mesaj} sorun={s} />
              ))}
          </div>
        )}
        {yt && (
          <div>
            <Etiket id={`${id}-b`} sag={<Sayac sayi={m.baslik.trim().length} sinir={sinir.baslik} />}>
              Başlık
            </Etiket>
            <input id={`${id}-b`} {...baslik.ozellik} className="alan font-semibold" value={m.baslik} onChange={(e) => degistir({ baslik: e.target.value })} />
            {baslik.satirlar}
          </div>
        )}
        <div>
          <Etiket id={`${id}-a`} sag={<Sayac sayi={yt ? bayt(tam) : tam.length} sinir={sinir.aciklama} />}>
            Açıklama
          </Etiket>
          <textarea id={`${id}-a`} {...aciklama.ozellik} className="alan" value={m.aciklama} onChange={(e) => degistir({ aciklama: e.target.value })} />
          {aciklama.satirlar}
        </div>
        <div>
          <Etiket
            id={`${id}-e`}
            yardim={yt ? "Aramada kullanılan sözler. Virgülle ayır." : "Metnin sonuna eklenir."}
            sag={yt ? <Sayac sayi={youtubeEtiketUzunlugu(etiketler)} sinir={sinir.etiketToplam} /> : <Sayac sayi={etiketler.length} sinir={sinir.etiketAdedi} birim="etiket" />}
          >
            {yt ? "Arama etiketleri" : "Etiketler"}
          </Etiket>
          <input
            id={`${id}-e`}
            {...etiket.ozellik}
            className="alan"
            value={m.etiketler}
            placeholder={yt ? "çizgi film, futbol" : "#çizgifilm #futbol"}
            onChange={(e) => degistir({ etiketler: e.target.value })}
          />
          {etiket.satirlar}
        </div>
        <PlatformAyarlari hesap={h} ayar={m.ayarlar} ayarla={ayarla} id={id} />
      </div>
    </article>
  );
}

function PlatformAyarlari({ hesap: h, ayar: a, ayarla, id }: { hesap: FormHesabi; ayar: HedefAyarlari; ayarla: (y: HedefAyarlari) => void; id: string }) {
  if (h.platform === "facebook" || (h.platform === "tiktok" && !h.dogrudanOlur)) return null;
  return (
    <div className="grid gap-x-5 gap-y-4 border-t border-cizgi pt-5 sm:grid-cols-2">
      {h.platform === "youtube" && (
        <>
          <Secenek id={`${id}-g`} ad="Kimler görsün?" deger={a.gizlilik ?? "public"} secenekler={YOUTUBE_GIZLILIKLERI} sec={(gizlilik) => ayarla({ gizlilik })} />
          <Secenek id={`${id}-k`} ad="Kategori" deger={a.kategori ?? "22"} secenekler={YOUTUBE_KATEGORILERI} sec={(kategori) => ayarla({ kategori })} />
          <div className="sm:col-span-2">
            <SecimKutusu checked={a.cocukIcin ?? false} onChange={(e) => ayarla({ cocukIcin: e.target.checked })} yardim="YouTube bunu yasal olarak soruyor. İşaretlenirse yorumlar kapanır.">
              Bu video çocuklar için hazırlandı
            </SecimKutusu>
          </div>
        </>
      )}
      {h.platform === "instagram" && (
        <div className="sm:col-span-2">
          <SecimKutusu checked={a.akistaGoster ?? true} onChange={(e) => ayarla({ akistaGoster: e.target.checked })}>
            Profil akışında da göster
          </SecimKutusu>
        </div>
      )}
      {h.platform === "tiktok" && (
        <>
          <Secenek
            id={`${id}-m`}
            ad="Nasıl gitsin?"
            deger={a.mod ?? "taslak"}
            secenekler={{ taslak: "TikTok gelen kutuma taslak olarak", dogrudan: "Doğrudan yayınla" }}
            sec={(mod) => ayarla({ mod: mod as "taslak" | "dogrudan" })}
          />
          {a.mod === "dogrudan" && (
            <>
              <Secenek id={`${id}-tg`} ad="Kimler görsün?" deger={a.gizlilik ?? ""} bos="Seç" secenekler={TIKTOK_GIZLILIKLERI} sec={(gizlilik) => ayarla({ gizlilik })} />
              <div className="space-y-1 sm:col-span-2">
                <SecimKutusu checked={a.yorum ?? false} onChange={(e) => ayarla({ yorum: e.target.checked })}>
                  Yorumlara izin ver
                </SecimKutusu>
                <SecimKutusu checked={a.duet ?? false} onChange={(e) => ayarla({ duet: e.target.checked })}>
                  Düete izin ver
                </SecimKutusu>
                <SecimKutusu checked={a.dikis ?? false} onChange={(e) => ayarla({ dikis: e.target.checked })}>
                  Birleştirmeye (Stitch) izin ver
                </SecimKutusu>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Secenek(p: { id: string; ad: string; deger: string; secenekler: Record<string, string>; bos?: string; sec: (d: string) => void }) {
  return (
    <div>
      <Etiket id={p.id}>{p.ad}</Etiket>
      <select id={p.id} className="alan" value={p.deger} onChange={(e) => p.sec(e.target.value)}>
        {p.bos && (
          <option value="" disabled>
            {p.bos}
          </option>
        )}
        {Object.entries(p.secenekler).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );
}
