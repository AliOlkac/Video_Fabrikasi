import type { Metadata } from "next";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { PlatformIkonu } from "@/bilesenler/ikonlar";
import { MarkaSecimi } from "@/bilesenler/marka-secimi";
import { Etiket, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { markalariGetir } from "@/lib/markalar";
import { PLATFORM_ADI, PLATFORMLAR, platformMu } from "@/lib/platformlar/tipler";
import { yoneticiGerekli } from "@/lib/yonetici";
import { elleEkle } from "../eylemler";

export const metadata: Metadata = { title: "Kullanıcı adıyla ekle" };

export default async function ElleEkleSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await yoneticiGerekli();
  const [{ platform, marka }, markalar] = await Promise.all([searchParams, markalariGetir()]);
  const secili = platformMu(platform) ? platform : undefined;
  const varsayilan = markalar.some((m) => m.id === marka) ? String(marka) : (markalar[0]?.id ?? "yeni");

  return (
    <>
      <SayfaBasligi geri={{ href: "/hesaplar", ad: "Hesaplar" }} baslik="Kullanıcı adıyla ekle" alt="Şifre ya da kurulum gerekmez." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <EylemFormu key={`${secili}:${varsayilan}`} eylem={elleEkle} className="kart space-y-6 p-5 sm:p-6">
          <fieldset>
            <legend className="mb-2 font-bold">Hesap nerede?</legend>
            <div className="grid grid-cols-2 gap-2.5 2xl:grid-cols-4">
              {PLATFORMLAR.map((p) => (
                <label key={p} className="block cursor-pointer">
                  <input type="radio" name="platform" value={p} required defaultChecked={p === secili} className="peer sr-only" />
                  <span className="flex min-h-[60px] items-center gap-2.5 rounded-alan border-2 border-cizgi px-3 font-bold peer-checked:border-metin peer-checked:bg-yuzey-2 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--odak)] hover:border-cizgi-koyu">
                    <PlatformIkonu platform={p} />
                    {PLATFORM_ADI[p]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Etiket id="ad" yardim="Profilinin bağlantısını da yapıştırabilirsin. Facebook sayfasıysa sayfanın adını yaz.">
              Kullanıcı adı
            </Etiket>
            <input id="ad" name="ad" required maxLength={200} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="@kanaladi" aria-describedby="ad-yardim" className="alan" />
          </div>
          <div>
            <Etiket id="marka" yardim="Claude metinleri bu markanın diliyle yazar.">
              Marka
            </Etiket>
            <MarkaSecimi id="marka" markalar={markalar.map(({ id, ad, onayGerekli }) => ({ id, ad, onayGerekli }))} varsayilan={varsayilan} />
          </div>
          <GonderDugmesi bekleyen="Ekleniyor">Hesabı ekle</GonderDugmesi>
        </EylemFormu>

        <Uyari baslik="Bu hesapta nasıl paylaşılır?">
          <ol className="mt-1 list-decimal space-y-1.5 pl-5">
            <li>Claude açıklamayı ve etiketleri yazar, sen onaylarsın.</li>
            <li>Saati gelince Masa&apos;da &quot;paylaş&quot; işi belirir.</li>
            <li>Metni tek dokunuşla kopyalar, videoyu telefonuna alır, uygulamada paylaşırsın.</li>
          </ol>
        </Uyari>
      </div>
    </>
  );
}
