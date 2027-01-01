import { Fragment } from "react";
import { ayarOzeti } from "@/lib/hedef-ozeti";
import { tamMetin } from "@/lib/metin";
import type { HedefTam } from "@/lib/paylasimlar";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { PlatformIkonu } from "./ikonlar";
import { HesapAdi } from "./parcalar";

type Kutu = { hedefler: HedefTam[]; baslik: string; metin: string; etiketler: string[] };

/** Aynı metni kullanan hesaplar tek kutuda toplanır. */
function kutula(hedefler: HedefTam[]): Kutu[] {
  const kutular: Kutu[] = [];
  for (const h of hedefler) {
    const metin = tamMetin(h.platform, h);
    const etiketler = h.platform === "youtube" ? h.etiketler : [];
    const ayni = kutular.find((k) => k.metin === metin && k.baslik === h.baslik && k.etiketler.join() === etiketler.join());
    if (ayni) ayni.hedefler.push(h);
    else kutular.push({ hedefler: [h], baslik: h.baslik, metin, etiketler });
  }
  return kutular;
}

/** Hesaplarda görünecek metinler */
export function MetinOnizleme({ hedefler }: { hedefler: HedefTam[] }) {
  const kutular = kutula(hedefler);
  return (
    <div className={`gap-3 *:mb-3 *:break-inside-avoid ${kutular.length > 1 ? "md:columns-2" : ""}`}>
      {kutular.map((k) => (
        <article key={k.hedefler[0]!.id} className="rounded-[14px] border border-cizgi bg-yuzey p-5 text-metin">
          <h3 className="flex flex-wrap gap-x-4 gap-y-2 tracking-normal">
            {k.hedefler.map((h) => (
              <HesapAdi key={h.id} hesap={h.hesap} />
            ))}
          </h3>
          {k.baslik && <p className="mt-4 text-orta font-bold break-words">{k.baslik}</p>}
          <KutuIci kutu={k} />
        </article>
      ))}
    </div>
  );
}

/** Aynı metinlerin dar sütuna sığan hâli: hesap adları yerine platform simgeleri */
export function MetinSutunu({ hedefler }: { hedefler: HedefTam[] }) {
  return (
    <div className="satirlar">
      {kutula(hedefler).map((k) => (
        <article key={k.hedefler[0]!.id} className="py-5 first:pt-0 last:pb-0">
          <h3 className="flex flex-wrap items-center gap-1.5 text-kucuk font-semibold tracking-normal text-ikincil">
            {k.hedefler.map((h) => (
              <PlatformIkonu key={h.id} platform={h.platform} boyut={22} />
            ))}
            <span className="ml-1">{k.hedefler.map((h) => PLATFORM_ADI[h.platform]).join(", ")}</span>
          </h3>
          {k.baslik && <p className="mt-2.5 font-bold break-words">{k.baslik}</p>}
          <KutuIci kutu={k} />
        </article>
      ))}
    </div>
  );
}

function KutuIci({ kutu: k }: { kutu: Kutu }) {
  return (
    <>
      <MetinGovdesi metin={k.metin} />
      {k.etiketler.length > 0 && <AramaEtiketleri etiketler={k.etiketler} />}
      <div className="mt-3 space-y-1">
        {k.hedefler.map((h) => (
          <AyarSatirlari key={h.id} hedef={h} ad={k.hedefler.length > 1 ? PLATFORM_ADI[h.platform] : undefined} />
        ))}
      </div>
    </>
  );
}

export function AramaEtiketleri({ etiketler }: { etiketler: string[] }) {
  return (
    <p className="mt-3 text-kucuk break-words text-ikincil">
      <b>Arama etiketleri:</b> {etiketler.join(", ")}
    </p>
  );
}

/** Görünürlük, kategori gibi seçimler tek satırda; alışılmışın dışındakiler koyu */
export function AyarSatirlari({ hedef: h, ad }: { hedef: HedefTam; ad?: string }) {
  return (
    <p className="text-kucuk text-ikincil">
      {ad && <b>{ad}: </b>}
      {ayarOzeti(h).map((a, i) => (
        <Fragment key={a.metin}>
          {i > 0 && " · "}
          {a.onemli ? <b className="text-metin">{a.metin}</b> : a.metin}
        </Fragment>
      ))}
    </p>
  );
}

/** Metin hiçbir yerde kısaltılmaz: onaylanan, sonuna kadar görünen metindir. */
export function MetinGovdesi({ metin }: { metin: string }) {
  if (!metin) return <p className="text-ikincil not-first:mt-3">Açıklama yok.</p>;
  return (
    <p className="break-words whitespace-pre-wrap not-first:mt-3">
      {metin.split(/(#[\p{L}\p{N}_]+)/gu).map((parca, i) =>
        parca.startsWith("#") && parca.length > 1 ? (
          <span key={i} className="font-semibold text-mavi">
            {parca}
          </span>
        ) : (
          parca
        ),
      )}
    </p>
  );
}
