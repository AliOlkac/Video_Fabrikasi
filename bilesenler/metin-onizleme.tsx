import { tamMetin } from "@/lib/metin";
import type { HedefTam } from "@/lib/paylasimlar";
import { HesapAdi } from "./parcalar";

/** Hesaplarda görünecek metinler. Aynı metni kullanan hesaplar tek kutuda toplanır. */
export function MetinOnizleme({ hedefler }: { hedefler: HedefTam[] }) {
  const kutular: { hedefler: HedefTam[]; baslik: string; metin: string; etiketler: string[] }[] = [];
  for (const h of hedefler) {
    const metin = tamMetin(h.platform, h);
    const etiketler = h.platform === "youtube" ? h.etiketler : [];
    const ayni = kutular.find((k) => k.metin === metin && k.baslik === h.baslik && k.etiketler.join() === etiketler.join());
    if (ayni) ayni.hedefler.push(h);
    else kutular.push({ hedefler: [h], baslik: h.baslik, metin, etiketler });
  }
  return (
    <div className={`grid gap-3 ${kutular.length > 1 ? "md:grid-cols-2" : ""}`}>
      {kutular.map((k) => (
        <article key={k.hedefler[0]!.id} className="rounded-[14px] border border-cizgi bg-yuzey p-5 text-metin">
          <h3 className="flex flex-wrap gap-x-4 gap-y-2 tracking-normal">
            {k.hedefler.map((h) => (
              <HesapAdi key={h.id} hesap={h.hesap} />
            ))}
          </h3>
          {k.baslik && <p className="mt-4 text-orta font-bold break-words">{k.baslik}</p>}
          <MetinGovdesi metin={k.metin} />
          {k.etiketler.length > 0 && (
            <p className="mt-3 text-kucuk text-ikincil">
              <b>Arama etiketleri:</b> {k.etiketler.join(", ")}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

export function MetinGovdesi({ metin }: { metin: string }) {
  if (!metin) return <p className="text-ikincil not-first:mt-3">Açıklama yok.</p>;
  return (
    <p className="max-h-[340px] overflow-y-auto not-first:mt-3 break-words whitespace-pre-wrap">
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
