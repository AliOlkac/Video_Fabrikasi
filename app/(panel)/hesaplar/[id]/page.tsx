import { Check, RefreshCw, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DugmeBag, dugmeSinifi } from "@/bilesenler/dugme";
import { EkleBagi } from "@/bilesenler/ekle-bagi";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { MarkaSecimi } from "@/bilesenler/marka-secimi";
import { Bolum, Etiket, Hap, HesapResmi, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { YayinSatiri } from "@/bilesenler/yayin-satiri";
import { ayarOku } from "@/lib/ayarlar";
import { eklemeYolu, type EklemeYolu } from "@/lib/ekleme-yolu";
import { hesapGetir, type HesapGorunum } from "@/lib/hesaplar";
import { markalariGetir } from "@/lib/markalar";
import { yayinAni } from "@/lib/masa";
import { paylasimlariGetir } from "@/lib/paylasimlar";
import { PLATFORM_ADI, PLATFORMDA } from "@/lib/platformlar/tipler";
import { uygulamaDurumlari } from "@/lib/uygulamalar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { okunakliZaman } from "@/lib/zaman";
import { hesabiKaldir, hesabiKaydet, simdiKontrolEt } from "../eylemler";

export const metadata: Metadata = { title: "Hesap" };

export default async function HesapSayfasi({ params }: { params: Promise<{ id: string }> }) {
  await yoneticiGerekli();
  const { id } = await params;
  const h = await hesapGetir(id);
  if (!h || h.durum === "kapali") notFound();
  const [markalar, uygulamalar, paylasimlar, dilim] = await Promise.all([markalariGetir(), uygulamaDurumlari(), paylasimlariGetir({ hesapId: id, sinir: 6 }), ayarOku("saatDilimi")]);
  const simdi = new Date();
  const marka = markalar.find((m) => m.id === h.markaId);
  const otomatik = h.baglantiTuru === "api";
  const yol = eklemeYolu(h.platform, uygulamalar, h.markaId);
  const bitis = h.platform === "instagram" || h.platform === "facebook" ? h.erisimBitis : h.yenilemeBitis;
  const yetenekler = otomatik ? yetenekleri(h) : [];
  // Google yalnızca deneme modundaki uygulamanın iznine bitiş tarihi koyar.
  const deneme = h.platform === "youtube" && otomatik && h.yenilemeBitis !== null;

  return (
    <>
      <SayfaBasligi
        geri={{ href: "/hesaplar", ad: "Hesaplar" }}
        simge={<HesapResmi hesap={h} renk={marka?.renk} boyut={72} zemin="zemin" />}
        baslik={h.ad}
        alt={[PLATFORM_ADI[h.platform], h.kullaniciAdi].filter(Boolean).join(" · ")}
      />

      {h.durum === "yeniden_bagla" && (
        <section className="mb-6 rounded-kart bg-kirmizi-zemin p-5 sm:p-6">
          <h2 className="text-orta">Bu hesap yeniden bağlanmalı</h2>
          <p className="mt-1 max-w-[68ch]">{h.durumNotu ?? "Hesabın izni düşmüş."} Bağlanana kadar bu hesaba yayın yapılamaz.</p>
          {deneme && (
            <p className="mt-1 max-w-[68ch]">
              Google uygulaman deneme modunda kaldığı için izin her 7 günde bir düşüyor. Bir daha düşmesin diye önce{" "}
              <Link href="/kurulum/youtube#yayina-al" className="bag">
                Google&apos;da yayına al
              </Link>
              , sonra yeniden bağla.
            </p>
          )}
          <YenidenBagla hesap={h} yol={yol} />
        </section>
      )}

      {deneme && h.durum === "bagli" && (
        <div className="mb-6">
          <Uyari ton="uyari" baslik={`Bu kanalın izni ${okunakliZaman(h.yenilemeBitis!, dilim, simdi)} bitecek`}>
            <p>Google uygulaman deneme modunda kaldığı için izin her 7 günde bir düşer. İki adımda kalıcı olur:</p>
            <ol className="mt-3 space-y-3">
              <li className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="flex-1 basis-[240px]">1. Google&apos;da uygulamayı yayına al (Publish app).</span>
                <DugmeBag href="/kurulum/youtube#yayina-al" tur="cerceve" kucuk>
                  Nasıl yapılır?
                </DugmeBag>
              </li>
              <li className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="flex-1 basis-[240px]">2. Sonra kanalı bir kez yeniden bağla.</span>
                <EkleBagi yol={yol} className={dugmeSinifi("cerceve", true)}>
                  Yeniden bağla
                </EkleBagi>
              </li>
            </ol>
          </Uyari>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="kart p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-orta">Paylaşım şekli</h2>
            {otomatik ? h.durum === "bagli" && <Hap ton="yesil">Bağlı</Hap> : <Hap>Elle paylaşım</Hap>}
          </div>
          <p className="mt-2 text-ikincil">{aciklama(h)}</p>
          {yetenekler.length > 0 && (
            <ul className="mt-4 space-y-2">
              {yetenekler.map((y) => (
                <li key={y.ad} className="flex items-start gap-3">
                  {y.var ? <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-yesil" strokeWidth={3} /> : <X aria-hidden className="mt-0.5 size-5 shrink-0 text-ikincil" strokeWidth={3} />}
                  <span className={y.var ? "font-semibold" : "text-ikincil"}>
                    {y.ad}
                    {!y.var && <span className="sr-only"> (izin yok)</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {otomatik && (
            <dl className="mt-5 space-y-1.5 border-t border-cizgi pt-4 text-kucuk">
              <Bilgi ad="Son kontrol" deger={h.sonKontrol ? okunakliZaman(h.sonKontrol, dilim, simdi) : "Henüz yapılmadı"} />
              {bitis && <Bilgi ad="İznin bittiği tarih" deger={okunakliZaman(bitis, dilim, simdi)} />}
            </dl>
          )}
          {otomatik ? (
            <EylemFormu eylem={simdiKontrolEt} gizli={{ id: h.id }} className="mt-5">
              <GonderDugmesi tur="cerceve" kucuk bekleyen="Bakılıyor">
                <RefreshCw aria-hidden className="size-[18px]" />
                Şimdi kontrol et
              </GonderDugmesi>
            </EylemFormu>
          ) : (
            h.platform !== "tiktok" && (
              <div className="mt-5">
                <EkleBagi yol={yol} className={dugmeSinifi("cerceve", true)}>
                  Otomatik paylaşıma geçir
                </EkleBagi>
              </div>
            )
          )}
        </section>

        <EylemFormu key={`${h.markaId ?? "yok"}:${h.ad}`} eylem={hesabiKaydet} gizli={{ id: h.id }} className="kart p-5 sm:p-6">
          {!otomatik && (
            <div className="mb-5">
              <Etiket id="ad">{h.platform === "facebook" ? "Sayfanın adı" : "Kullanıcı adı"}</Etiket>
              <input id="ad" name="ad" required maxLength={200} autoCapitalize="none" autoCorrect="off" spellCheck={false} defaultValue={h.kullaniciAdi ?? h.ad} className="alan" />
            </div>
          )}
          <Etiket id="marka" yardim="Claude metinleri bu markanın diline ve kurallarına göre yazar. Onay kuralı da markadan gelir.">
            Marka
          </Etiket>
          <MarkaSecimi id="marka" markalar={markalar.map(({ id, ad, onayGerekli }) => ({ id, ad, onayGerekli }))} varsayilan={h.markaId ?? ""} oneri={h.ad} />
          <GonderDugmesi className="mt-4" kucuk bekleyen="Kaydediliyor">
            Kaydet
          </GonderDugmesi>
        </EylemFormu>
      </div>

      {h.platform === "tiktok" && !otomatik && (
        <div className="mt-6">
          <Uyari baslik="TikTok neden elle?">
            TikTok, kişisel panellerin herkese açık video paylaşmasına izin vermiyor. Bu yüzden son dokunuşu sen yaparsın; metin, etiketler ve video hazır gelir.
          </Uyari>
        </div>
      )}

      {paylasimlar.length > 0 && (
        <Bolum baslik="Son paylaşımlar">
          <ul className="kart satirlar overflow-hidden">
            {paylasimlar.map((p) => (
              <YayinSatiri key={p.id} an={p.zaman || p.onaylandi ? yayinAni(p) : null} paylasim={p} dilim={dilim} simdi={simdi} />
            ))}
          </ul>
        </Bolum>
      )}

      <div className="mt-10">
        <EylemPenceresi
          dugme="Hesabı panelden kaldır"
          dugmeTuru="tehlike"
          baslik={`${h.kullaniciAdi ?? h.ad} kaldırılsın mı?`}
          eylem={hesabiKaldir}
          gizli={{ id: h.id }}
          onayYazisi="Evet, kaldır"
          onayTuru="tehlike"
          vazgecYazisi="Hayır, kalsın"
        >
          Panel bu hesaba artık yayın yapmaz ve sakladığı izni siler. Yayınlanmış videolar {PLATFORMDA[h.platform]} kalır. Hesabı istediğin zaman yeniden ekleyebilirsin.
        </EylemPenceresi>
      </div>
    </>
  );
}

function Bilgi({ ad, deger }: { ad: string; deger: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-ikincil">{ad}</dt>
      <dd className="font-semibold">{deger}</dd>
    </div>
  );
}

function YenidenBagla({ hesap: h, yol }: { hesap: HesapGorunum; yol: EklemeYolu }) {
  const meta = h.platform === "instagram" || h.platform === "facebook";
  const hedef = meta ? { href: "/kurulum/meta#jeton", disari: false } : yol;
  return (
    <EkleBagi yol={hedef} className={dugmeSinifi("ana", false, "mt-4")}>
      {meta ? "Yeni jeton yapıştır" : "Yeniden bağla"}
    </EkleBagi>
  );
}

function aciklama(h: HesapGorunum): string {
  if (h.baglantiTuru === "elle")
    return "Panel videoyu, metni ve etiketleri hazırlar. Saati gelince Masa'da seni bekler, uygulamada sen paylaşırsın. Telefonuna bildirim gelmez; o saatte paneli açman gerekir.";
  if (h.platform === "tiktok" && !h.kapsamlar.includes("video.publish")) return "Video, TikTok uygulamasındaki gelen kutuna taslak olarak düşer. Metni yapıştırıp yayınlamak sana kalır.";
  return "Onayladığın paylaşımlar saatinde kendiliğinden yayınlanır.";
}

function yetenekleri(h: HesapGorunum): { ad: string; var: boolean }[] {
  const k = (...izinler: string[]) => izinler.every((i) => h.kapsamlar.includes(i));
  switch (h.platform) {
    case "youtube":
      return [
        { ad: "Video yükleme", var: true },
        { ad: "İzlenme ve beğeni sayılarını görme", var: true },
      ];
    case "tiktok":
      return [
        { ad: "Taslak gönderme", var: k("video.upload") },
        { ad: "Doğrudan paylaşma", var: k("video.publish") },
        { ad: "İzlenme sayılarını görme", var: k("video.list") },
      ];
    case "instagram":
      return [
        { ad: "Reels paylaşma", var: k("instagram_basic", "instagram_content_publish") },
        { ad: "İzlenme ve etkileşim sayılarını görme", var: k("instagram_manage_insights") },
      ];
    case "facebook":
      return [
        { ad: "Sayfada Reels ve video paylaşma", var: k("pages_show_list", "pages_read_engagement", "pages_manage_posts") },
        { ad: "İzlenme ve etkileşim sayılarını görme", var: k("read_insights") },
      ];
  }
}
