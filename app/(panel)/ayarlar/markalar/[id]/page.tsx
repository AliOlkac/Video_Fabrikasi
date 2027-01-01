import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DugmeBag } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Bolum, Etiket, HesapResmi, SayfaBasligi } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { SecimKutusu } from "@/bilesenler/secim";
import type { Marka } from "@/lib/db/sema";
import { hesaplariGetir } from "@/lib/hesaplar";
import { MARKA_RENKLERI } from "@/lib/marka-tipleri";
import { markaGetir } from "@/lib/markalar";
import { YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "@/lib/platformlar/secenekler";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { yoneticiGerekli } from "@/lib/yonetici";
import { markayiSil, onayKuraliniKaydet, rehberiKaydet, varsayilanlariKaydet } from "../../eylemler";
import { DILLER } from "../../secenekler";

export const metadata: Metadata = { title: "Marka" };

export default async function MarkaSayfasi({ params }: { params: Promise<{ id: string }> }) {
  await yoneticiGerekli();
  const { id } = await params;
  const m = await markaGetir(id);
  if (!m) notFound();
  const hesaplar = (await hesaplariGetir()).filter((h) => h.markaId === id);

  return (
    <div className="max-w-[860px]">
      <SayfaBasligi
        geri={{ href: "/ayarlar#markalar", ad: "Ayarlar" }}
        simge={<span aria-hidden className="size-6 shrink-0 rounded-full" style={{ background: m.renk }} />}
        baslik={m.ad}
        alt="Claude bu markaya metin yazmadan önce bu sayfayı okur."
      />

      <Rehber m={m} />
      <Onay m={m} />
      <Varsayilanlar m={m} />

      <Bolum
        baslik="Hesapları"
        sag={
          <DugmeBag href="/hesaplar" tur="cerceve" kucuk>
            Hesap ekle
          </DugmeBag>
        }
      >
        {hesaplar.length > 0 ? (
          <ul className="kart satirlar overflow-hidden">
            {hesaplar.map((h) => (
              <li key={h.id}>
                <Link href={`/hesaplar/${h.id}`} className="flex min-h-[72px] items-center gap-5 px-5 py-3 transition-colors hover:bg-yuzey-2">
                  <HesapResmi hesap={h} renk={m.renk} />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{h.kullaniciAdi ?? h.ad}</span>
                    <span className="block text-kucuk text-ikincil">{PLATFORM_ADI[h.platform]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="kart p-5 text-ikincil">Bu markanın hesabı yok. Yeni hesap eklerken ya da var olan bir hesabın sayfasında bu markayı seçebilirsin.</p>
        )}
      </Bolum>

      <div className="mt-10">
        <EylemPenceresi
          dugme="Markayı sil"
          dugmeTuru="tehlike"
          baslik={`${m.ad} silinsin mi?`}
          eylem={markayiSil}
          gizli={{ id: m.id }}
          onayYazisi="Evet, sil"
          onayTuru="tehlike"
          vazgecYazisi="Hayır, kalsın"
        >
          Yazım rehberi silinir. Hesapları ve videoları panelde markasız olarak kalır; markasız hesapların paylaşımları her zaman onayını bekler.
        </EylemPenceresi>
      </div>
    </div>
  );
}

function Rehber({ m }: { m: Marka }) {
  const r = m.rehber;
  return (
    <EylemFormu eylem={rehberiKaydet} gizli={{ id: m.id }} className="kart space-y-6 p-5 sm:p-7">
      <h2 className="text-bolum">Yazım rehberi</h2>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <Etiket id="ad">Markanın adı</Etiket>
          <input id="ad" name="ad" required maxLength={60} defaultValue={m.ad} className="alan" />
        </div>
        <fieldset>
          <legend className="mb-2 font-bold">Rengi</legend>
          <div className="grid grid-cols-[repeat(4,44px)] gap-x-1 gap-y-2 xl:grid-cols-[repeat(8,44px)]">
            {MARKA_RENKLERI.map((x) => (
              <label key={x.kod} className="relative grid size-11 cursor-pointer place-items-center">
                <input type="radio" name="renk" value={x.kod} defaultChecked={m.renk === x.kod} className="peer sr-only" />
                <span
                  className="size-9 rounded-full ring-offset-2 ring-offset-yuzey peer-checked:ring-3 peer-checked:ring-metin peer-focus-visible:outline-3 peer-focus-visible:outline-offset-6 peer-focus-visible:outline-[var(--odak)]"
                  style={{ background: x.kod }}
                />
                <span className="sr-only">{x.ad}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <Metin id="tanitim" ad="Bu kanal ne anlatıyor?" deger={r.tanitim} ornek="Hayvanların bilinmeyen yönlerini anlatan kısa belgeseller. Her video tek bir şaşırtıcı bilgiye odaklanır." />
      <div className="grid gap-6 sm:grid-cols-2">
        <Metin id="hedefKitle" ad="Kime sesleniyor?" deger={r.hedefKitle} ornek="Merak eden her yaştan insan, en çok 18-35" />
        <Metin id="ton" ad="Nasıl konuşuyor?" deger={r.ton} ornek="Samimi, meraklı, sen diliyle. Abartısız." />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Kisa id="sabitEtiketler" ad="Her zaman eklenecek etiketler" yardim="Virgülle ayır." deger={r.sabitEtiketler?.join(", ")} ornek="belgesel, hayvanlar" />
        <Kisa id="yasakliKelimeler" ad="Kullanılmayacak kelimeler" yardim="Virgülle ayır." deger={r.yasakliKelimeler?.join(", ")} ornek="şok, inanılmaz" />
      </div>
      <div className="sm:w-1/2 sm:pr-3">
        <Etiket id="dil">Metinlerin dili</Etiket>
        <select id="dil" name="dil" defaultValue={r.dil ?? "tr"} className="alan">
          {Object.entries(DILLER).map(([k, ad]) => (
            <option key={k} value={k}>
              {ad}
            </option>
          ))}
          {r.dil && !(r.dil in DILLER) && <option value={r.dil}>{r.dil}</option>}
        </select>
      </div>
      <Metin id="kurallar" ad="Başka kuralların" deger={r.kurallar} ornek="Başlıklar soru ile bitsin. Açıklamanın sonunda takip çağrısı olsun. Emoji kullanma." />
      <GonderDugmesi bekleyen="Kaydediliyor">Rehberi kaydet</GonderDugmesi>
    </EylemFormu>
  );
}

function Onay({ m }: { m: Marka }) {
  return (
    <Bolum baslik="Onay">
      <EylemFormu key={String(m.onayGerekli)} eylem={onayKuraliniKaydet} gizli={{ id: m.id }} className="kart p-5 sm:p-7">
        <fieldset className="space-y-2.5">
          <legend className="sr-only">Claude bu marka için paylaşım hazırlayınca</legend>
          <OnaySecimi deger="evet" secili={m.onayGerekli} ad="Önce ben onaylayayım" aciklama="Claude'un hazırladığı her paylaşım Masa'da onayını bekler." />
          <OnaySecimi
            deger="hayir"
            secili={!m.onayGerekli}
            ad="Onaysız yayınlansın"
            aciklama="Claude'un hazırladığı paylaşım sana sorulmadan saatinde çıkar. Claude'un bu markadaki metinlerine alıştıktan sonra seç."
          />
        </fieldset>
        <GonderDugmesi className="mt-5" bekleyen="Kaydediliyor">
          Onay kuralını kaydet
        </GonderDugmesi>
      </EylemFormu>
    </Bolum>
  );
}

function OnaySecimi({ deger, secili, ad, aciklama }: { deger: string; secili: boolean; ad: string; aciklama: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-alan border-2 border-cizgi p-4 has-checked:border-ana has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--odak)]">
      <input type="radio" name="onay" value={deger} defaultChecked={secili} className="mt-0.5 size-[22px] shrink-0 accent-[var(--ana)] outline-none" />
      <span>
        <span className="block font-bold">{ad}</span>
        <span className="block text-kucuk text-ikincil">{aciklama}</span>
      </span>
    </label>
  );
}

function Varsayilanlar({ m }: { m: Marka }) {
  const v = m.varsayilan;
  return (
    <Bolum baslik="Hazır seçimler" alt="Yeni paylaşım bu seçimlerle başlar. Sen ya da Claude her paylaşımda değiştirebilir.">
      <EylemFormu eylem={varsayilanlariKaydet} gizli={{ id: m.id }} className="kart space-y-5 p-5 sm:p-7">
        <SecimKutusu
          name="yapayZeka"
          defaultChecked={v.youtube?.yapayZeka ?? false}
          yardim="Gerçekçi görünen yapay zekâ görüntüsü ya da sesi kullanıyorsan işaretle. Dört platformda da izleyiciye etiketle gösterilir."
        >
          Videolar yapay zekâ ile üretiliyor
        </SecimKutusu>
        <SecimKutusu name="cocukIcin" defaultChecked={v.youtube?.cocukIcin ?? false} yardim="YouTube bunu yasal olarak soruyor. İşaretlenirse yorumlar kapanır.">
          Videolar çocuklar için hazırlanıyor
        </SecimKutusu>
        <SecimKutusu name="akistaGoster" defaultChecked={v.instagram?.akistaGoster ?? true}>
          Instagram Reels profil akışında da görünsün
        </SecimKutusu>
        <div className="grid gap-5 border-t border-cizgi pt-5 sm:grid-cols-2">
          <Secenek id="gizlilik" ad="YouTube'da kimler görsün?" deger={v.youtube?.gizlilik ?? "public"} secenekler={YOUTUBE_GIZLILIKLERI} />
          <Secenek id="kategori" ad="YouTube kategorisi" deger={v.youtube?.kategori ?? "22"} secenekler={YOUTUBE_KATEGORILERI} />
        </div>
        <GonderDugmesi bekleyen="Kaydediliyor">Seçimleri kaydet</GonderDugmesi>
      </EylemFormu>
    </Bolum>
  );
}

function Metin({ id, ad, deger, ornek }: { id: string; ad: string; deger?: string; ornek: string }) {
  return (
    <div>
      <Etiket id={id}>{ad}</Etiket>
      <textarea id={id} name={id} maxLength={4000} defaultValue={deger} placeholder={`Örneğin: ${ornek}`} className="alan min-h-[104px]" />
    </div>
  );
}

function Kisa({ id, ad, yardim, deger, ornek }: { id: string; ad: string; yardim: string; deger?: string; ornek: string }) {
  return (
    <div>
      <Etiket id={id} yardim={yardim}>
        {ad}
      </Etiket>
      <input id={id} name={id} maxLength={2000} defaultValue={deger} placeholder={ornek} aria-describedby={`${id}-yardim`} className="alan" />
    </div>
  );
}

function Secenek({ id, ad, deger, secenekler }: { id: string; ad: string; deger: string; secenekler: Record<string, string> }) {
  return (
    <div>
      <Etiket id={id}>{ad}</Etiket>
      <select id={id} name={id} defaultValue={deger} className="alan">
        {Object.entries(secenekler)
          .sort((a, b) => Number(a[0]) - Number(b[0]) || 0)
          .map(([k, x]) => (
            <option key={k} value={k}>
              {x}
            </option>
          ))}
      </select>
    </div>
  );
}
