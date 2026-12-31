import { ChevronRight, Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DugmeBag } from "@/bilesenler/dugme";
import { EkleBagi } from "@/bilesenler/ekle-bagi";
import { PlatformIkonu } from "@/bilesenler/ikonlar";
import { Bolum, Hap, HesapResmi, SayfaBasligi } from "@/bilesenler/parcalar";
import { eklemeYolu } from "@/lib/ekleme-yolu";
import { hesaplariGetir, type HesapGorunum } from "@/lib/hesaplar";
import { markalariGetir } from "@/lib/markalar";
import { PLATFORM_ADI, PLATFORMLAR } from "@/lib/platformlar/tipler";
import { uygulamaDurumlari } from "@/lib/uygulamalar";
import { yoneticiGerekli } from "@/lib/yonetici";

export const metadata: Metadata = { title: "Hesaplar" };

export default async function HesaplarSayfasi() {
  await yoneticiGerekli();
  const [hesaplar, markalar, uygulamalar] = await Promise.all([hesaplariGetir(), markalariGetir(), uygulamaDurumlari()]);
  const markasiz = hesaplar.filter((h) => !markalar.some((m) => m.id === h.markaId));

  return (
    <>
      <SayfaBasligi baslik="Hesaplar" alt="Videolarının paylaşıldığı yerler. Claude yalnızca burada gördüğün hesaplar için paylaşım hazırlayabilir.">
        <DugmeBag href="/kurulum" tur="cerceve" kucuk>
          Kurulum durumu
        </DugmeBag>
      </SayfaBasligi>

      <section aria-labelledby="ekle-baslik" className="kart p-5 sm:p-6">
        <h2 id="ekle-baslik" className="text-orta">
          Hesap ekle
        </h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {PLATFORMLAR.map((p) => {
            const yol = eklemeYolu(p, uygulamalar);
            return (
              <li key={p}>
                <EkleBagi yol={yol} className="flex h-full flex-col gap-3 rounded-[14px] border-2 border-cizgi p-4 transition-colors hover:border-metin sm:flex-row sm:items-center sm:gap-3.5">
                  <PlatformIkonu platform={p} boyut={44} />
                  <span className="min-w-0">
                    <span className="block text-orta leading-tight font-extrabold">{PLATFORM_ADI[p]}</span>
                    <span className="mt-1 block text-kucuk leading-snug text-ikincil">{yol.metin}</span>
                  </span>
                </EkleBagi>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 max-w-[78ch] text-kucuk text-ikincil">
          Kurulumla uğraşmak istemezsen her hesabı{" "}
          <Link href="/hesaplar/elle" className="bag">
            yalnızca kullanıcı adıyla ekleyebilirsin
          </Link>
          . Panel videoyu ve metni hazırlar, sen telefondan paylaşırsın.
        </p>
      </section>

      {(markalar.length > 0 || hesaplar.length > 0) && (
        <Bolum baslik="Markalar" alt="Aynı kanala ait hesaplar bir markada toplanır. Claude her markanın diline ve kurallarına göre yazar." sag={<YeniMarka />}>
          <div className="mt-3 grid items-start gap-5 lg:grid-cols-2">
            {markalar.map((m) => {
              const benim = hesaplar.filter((h) => h.markaId === m.id);
              const olmayan = PLATFORMLAR.filter((p) => !benim.some((h) => h.platform === p));
              return (
                <article key={m.id} className="kart overflow-hidden">
                  <header className="flex min-h-[64px] items-center gap-3 border-b border-cizgi px-5 py-2.5">
                    <span aria-hidden className="size-4 shrink-0 rounded-full" style={{ background: m.renk }} />
                    <h3 className="min-w-0 flex-1 text-orta break-words">{m.ad}</h3>
                    {!m.onayGerekli && <Hap ton="mavi">Onaysız yayınlar</Hap>}
                    <Link
                      href={`/ayarlar/markalar/${m.id}`}
                      aria-label={`${m.ad} markasını düzenle`}
                      className="-mr-2 grid size-11 shrink-0 place-items-center rounded-alan text-ikincil hover:bg-yuzey-2 hover:text-metin"
                    >
                      <Pencil aria-hidden className="size-5" />
                    </Link>
                  </header>
                  {benim.length > 0 ? (
                    <ul className="satirlar">
                      {benim.map((h) => (
                        <HesapSatiri key={h.id} hesap={h} renk={m.renk} />
                      ))}
                    </ul>
                  ) : (
                    <p className="px-5 py-5 text-ikincil">Bu markada henüz hesap yok.</p>
                  )}
                  {olmayan.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-cizgi bg-yuzey-2 px-5 py-3">
                      {olmayan.map((p) => (
                        <EkleBagi
                          key={p}
                          yol={eklemeYolu(p, uygulamalar, m.id)}
                          aria-label={`${m.ad} için ${PLATFORM_ADI[p]} hesabı ekle`}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-cizgi-koyu bg-yuzey px-3.5 text-kucuk font-bold hover:border-metin"
                        >
                          <Plus aria-hidden className="size-4" strokeWidth={3} />
                          <PlatformIkonu platform={p} boyut={20} />
                          {PLATFORM_ADI[p]}
                        </EkleBagi>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
            {markasiz.length > 0 && (
              <article className="kart overflow-hidden">
                <header className="flex min-h-[64px] items-center gap-3 border-b border-cizgi px-5 py-2.5">
                  <h3 className="text-orta">Markasız hesaplar</h3>
                </header>
                <ul className="satirlar">
                  {markasiz.map((h) => (
                    <HesapSatiri key={h.id} hesap={h} />
                  ))}
                </ul>
              </article>
            )}
          </div>
        </Bolum>
      )}
    </>
  );
}

function YeniMarka() {
  return (
    <Link href="/ayarlar#markalar" className="inline-flex min-h-11 items-center gap-2 font-semibold text-ikincil hover:text-metin">
      <Plus aria-hidden className="size-5" />
      Yeni marka
    </Link>
  );
}

function HesapSatiri({ hesap: h, renk }: { hesap: HesapGorunum; renk?: string }) {
  return (
    <li>
      <Link href={`/hesaplar/${h.id}`} className="flex items-center gap-3.5 px-5 py-3.5 hover:bg-yuzey-2">
        <HesapResmi hesap={h} renk={renk} />
        <span className="min-w-0 flex-1">
          <span className="sr-only">{PLATFORM_ADI[h.platform]}: </span>
          <span className="block truncate font-bold">{h.kullaniciAdi && h.kullaniciAdi.replace(/^@/, "") === h.ad ? h.kullaniciAdi : h.ad}</span>
          <span className="block truncate text-kucuk text-ikincil">{h.kullaniciAdi && h.kullaniciAdi.replace(/^@/, "") !== h.ad ? h.kullaniciAdi : PLATFORM_ADI[h.platform]}</span>
        </span>
        <BaglantiHapi hesap={h} />
        <ChevronRight aria-hidden className="size-5 shrink-0 text-ikincil" />
      </Link>
    </li>
  );
}

function BaglantiHapi({ hesap: h }: { hesap: HesapGorunum }) {
  if (h.durum === "yeniden_bagla") return <Hap ton="kirmizi">Yeniden bağla</Hap>;
  return h.baglantiTuru === "elle" ? <Hap>Elle paylaşım</Hap> : <Hap ton="yesil">Bağlı</Hap>;
}
