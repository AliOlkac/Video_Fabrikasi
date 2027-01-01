import type { Metadata } from "next";
import Link from "next/link";
import { dugmeSinifi, DugmeBag } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { BosDurum, Etiket, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { MarkaSecimi, type SecilecekMarka } from "@/bilesenler/marka-secimi";
import { AdaySatiri, BuyukAday, type GorunenAday } from "@/bilesenler/aday";
import { gosterilecekHata } from "@/lib/hata";
import { hesaplariGetir, metaHesaplariniBul, secimiOku, type MetaListesi } from "@/lib/hesaplar";
import { markaTahmini } from "@/lib/marka-tahmini";
import { markalariGetir } from "@/lib/markalar";
import type { Aday } from "@/lib/platformlar/ortak";
import { yayinIzniEksik } from "@/lib/platformlar/meta";
import { adayAnahtari, PLATFORM_ADI, PLATFORMLAR } from "@/lib/platformlar/tipler";
import { yoneticiGerekli } from "@/lib/yonetici";
import { secilenleriEkle } from "../eylemler";

export const metadata: Metadata = { title: "Hesap seç" };

const GERI = { href: "/hesaplar", ad: "Hesaplar" };

export default async function HesapSecSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await yoneticiGerekli();
  const { secim, platform, marka } = await searchParams;
  const [markalar, ekliler] = await Promise.all([markalariGetir(), hesaplariGetir()]);
  const markaListesi = markalar.map(({ id, ad, onayGerekli }) => ({ id, ad, onayGerekli }));

  const eklisi = (a: Aday) => ekliler.find((e) => e.platform === a.platform && e.hariciKimlik === a.hariciKimlik);
  // Ekrana yalnızca görünen bilgiler gider; anahtarlar sunucuda kalır.
  const gorunen = (a: Aday, istenenMarka: string | null, es?: Aday): GorunenAday => {
    const ekli = eklisi(a);
    // Facebook sayfasına bağlı Instagram hesabı aynı kanalındır: biri tanınınca diğeri de tanınır.
    const esMarkasi = es && (eklisi(es)?.markaId ?? markaTahmini(es, markalar));
    const marka = ekli ? (ekli.markaId ?? "") : (istenenMarka ?? markaTahmini(a, markalar) ?? esMarkasi ?? "yeni");
    return {
      anahtar: adayAnahtari(a),
      platform: a.platform,
      ad: a.ad,
      kullaniciAdi: a.kullaniciAdi,
      resimUrl: a.resimUrl,
      ekli: Boolean(ekli),
      izinEksik: yayinIzniEksik(a.platform, a.kapsamlar).length > 0,
      marka,
      yeniMarkaAdi: es && a.platform === "instagram" ? es.ad : a.ad,
    };
  };

  if (typeof secim === "string") {
    const s = await secimiOku(secim);
    if (!s) return <SuresiDoldu />;
    const adaylar = s.adaylar.map((a) => gorunen(a, s.markaId));
    const [tek] = adaylar;
    if (adaylar.length === 1 && tek) return <TekHesap aday={tek} markalar={markaListesi} secim={secim} />;
    return (
      <>
        <SayfaBasligi geri={GERI} baslik="Hangi hesaplar eklensin?" />
        <Liste adaylar={adaylar} markalar={markaListesi} secim={secim} />
      </>
    );
  }

  let liste: MetaListesi;
  try {
    liste = await metaHesaplariniBul();
  } catch (hata) {
    return (
      <>
        <SayfaBasligi geri={GERI} baslik="Hesaplar alınamadı" />
        <Uyari ton="uyari" baslik={gosterilecekHata(hata).mesaj}>
          Jetonu değiştirmen gerekiyorsa kurulumun son adımında yapabilirsin.
        </Uyari>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <DugmeBag href="/kurulum/meta#jeton">Kuruluma git</DugmeBag>
          <DugmeBag href="/hesaplar/sec" tur="cerceve">
            Yeniden dene
          </DugmeBag>
        </div>
      </>
    );
  }
  const istenen = markalar.some((m) => m.id === marka) ? String(marka) : null;
  const sira = (p: GorunenAday["platform"]) => (p === platform ? -1 : PLATFORMLAR.indexOf(p));
  const adaylar = liste.adaylar.map((a) => gorunen(a, istenen && a.platform === platform ? istenen : null, bagliHesap(a, liste.adaylar))).sort((a, b) => sira(a.platform) - sira(b.platform));

  const yeniVar = adaylar.some((a) => !a.ekli);

  return (
    <>
      <SayfaBasligi
        geri={GERI}
        baslik={adaylar.length > 0 && !yeniVar ? "Bütün hesapların zaten ekli" : "Hangi hesaplar eklensin?"}
        alt="Meta jetonunun ulaşabildiği Instagram hesapları ve Facebook sayfaları."
      />
      {liste.bilgi.eksik.length > 0 && (
        <div className="mb-5">
          <Uyari ton="uyari" baslik="Jetonda eksik izin var">
            <p>
              Jetonda şu izinler yok: <b className="break-words">{liste.bilgi.eksik.join(", ")}</b>.{" "}
              {adaylar.some((a) => a.izinEksik) ? "Bu yüzden aşağıda işaretlenemeyen hesaplara yayın yapılamaz." : "Bu yüzden bazı hesapların burada görünmeyebilir."} Hepsini işaretleyip{" "}
              <Link href="/kurulum/meta#jeton" className="bag">
                yeni bir jeton üret
              </Link>
              .
            </p>
          </Uyari>
        </div>
      )}
      {adaylar.length === 0 ? (
        <BosDurum
          baslik="Hiç hesap görünmüyor"
          eylem={
            <>
              <DugmeBag href="/kurulum/meta#sistem">Hesap atama adımına git</DugmeBag>
              <DugmeBag href="/hesaplar/sec" tur="cerceve">
                Yeniden bak
              </DugmeBag>
            </>
          }
        >
          Meta Business ayarlarında sistem kullanıcısına Facebook sayfalarını ve Instagram hesaplarını ata. Kişisel Facebook profilleri ve kişisel Instagram hesapları burada görünmez.
        </BosDurum>
      ) : (
        <Liste adaylar={adaylar} markalar={markaListesi} one={platform} />
      )}
      {adaylar.length > 0 && (
        <p className="mt-5 text-ikincil">
          Aradığın hesap yok mu? Meta Business ayarlarında sistem kullanıcısına ata, sonra bu sayfayı yenile.{" "}
          <Link href="/kurulum/meta#sistem" className="bag">
            Nasıl yapılır?
          </Link>
        </p>
      )}
    </>
  );
}

/** Facebook sayfasının Instagram hesabı ya da Instagram hesabının sayfası */
function bagliHesap(a: Aday, hepsi: Aday[]): Aday | undefined {
  if (a.platform === "facebook") return hepsi.find((b) => b.platform === "instagram" && b.hariciKimlik === a.bilgi.instagram);
  return hepsi.find((b) => b.platform === "facebook" && b.bilgi.instagram === a.hariciKimlik);
}

function Liste({ adaylar, markalar, secim, one }: { adaylar: GorunenAday[]; markalar: SecilecekMarka[]; secim?: string; one?: unknown }) {
  // Ekli hesapların izni bu sayfa açılmadan yenilendi; yayın izni olmayan hesap eklense de işe yaramaz.
  const secilebilir = (a: GorunenAday) => !a.ekli && !a.izinEksik;
  // Tek platform için gelindiyse yalnızca onun hesapları işaretli başlar.
  const baslangic = (a: GorunenAday) => secilebilir(a) && (one === undefined || a.platform === one);
  return (
    <EylemFormu eylem={secilenleriEkle} gizli={secim ? { secim } : undefined}>
      <ul className="kart satirlar overflow-hidden">
        {adaylar.map((a) => (
          <AdaySatiri key={a.anahtar} aday={a} markalar={markalar} secilebilir={secilebilir(a)} secili={baslangic(a)} />
        ))}
      </ul>
      {adaylar.some(secilebilir) && (
        <GonderDugmesi className="mt-5" bekleyen="Ekleniyor">
          Seçtiklerimi ekle
        </GonderDugmesi>
      )}
    </EylemFormu>
  );
}

function TekHesap({ aday: a, markalar, secim }: { aday: GorunenAday; markalar: SecilecekMarka[]; secim: string }) {
  return (
    <>
      <SayfaBasligi geri={GERI} baslik="Doğru hesap bu mu?" alt={`${PLATFORM_ADI[a.platform]} bu hesap için izin verdi.`} />
      <EylemFormu eylem={secilenleriEkle} gizli={{ secim, sec: a.anahtar }} className="kart max-w-[640px] p-5 sm:p-7">
        <BuyukAday aday={a} />
        <div className="mt-6">
          <Etiket id="marka" yardim="Aynı kanalın diğer hesaplarıyla birlikte duracağı yer.">
            Marka
          </Etiket>
          <MarkaSecimi id="marka" markalar={markalar} varsayilan={a.marka} oneri={a.yeniMarkaAdi} ek={a.anahtar} />
        </div>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <GonderDugmesi bekleyen="Kaydediliyor">Evet, bu hesabı ekle</GonderDugmesi>
          <a href={`/baglan/${a.platform}`} className={dugmeSinifi("cerceve")}>
            Başka hesap seç
          </a>
        </div>
      </EylemFormu>
    </>
  );
}

function SuresiDoldu() {
  return (
    <>
      <SayfaBasligi geri={GERI} baslik="Bu sayfanın süresi doldu" alt="Hesap eklenmediyse baştan başlaman yeterli; bir şey kaybolmadı." />
      <DugmeBag href="/hesaplar">Hesaplara dön</DugmeBag>
    </>
  );
}
