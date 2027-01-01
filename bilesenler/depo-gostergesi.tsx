import { TriangleAlert } from "lucide-react";
import { boyutMetni, MB } from "@/lib/boyut";
import { UCRETSIZ_INDIRME, type DepoKullanimi } from "@/lib/videolar";

const RENK = {
  bos: { dolu: "var(--mavi)", iz: "var(--mavi-zemin)" },
  dikkat: { dolu: "var(--kehribar)", iz: "var(--kehribar-zemin)" },
  dolu: { dolu: "var(--kirmizi)", iz: "var(--kirmizi-zemin)" },
};

/** Video deposunun ne kadarı dolu? Dolmaya yaklaşınca rengi ve yazısı değişir. */
export function DepoGostergesi({ depo, indirme }: { depo: DepoKullanimi; indirme: number | null }) {
  const oran = Math.min(1, depo.bayt / depo.sinir);
  const hal = oran >= 0.95 ? "dolu" : oran >= 0.8 ? "dikkat" : "bos";
  const { dolu, iz } = RENK[hal];
  const [dolan, toplam] = [boyutMetni(depo.bayt), boyutMetni(depo.sinir)];
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-baslik font-extrabold tracking-[-0.018em]">{dolan}</span>
        <span className="text-ikincil">
          / {toplam} dolu, {depo.adet} video
        </span>
      </p>
      <div
        role="meter"
        aria-label="Video deposunun doluluğu"
        aria-valuemin={0}
        aria-valuemax={Math.round(depo.sinir / MB)}
        aria-valuenow={Math.round(depo.bayt / MB)}
        aria-valuetext={`${dolan} dolu, toplam ${toplam}`}
        className="mt-3 h-3 overflow-hidden rounded-full"
        style={{ background: iz }}
      >
        <div className={`h-full rounded-full ${depo.bayt > 0 ? "min-w-1.5" : ""}`} style={{ width: `${oran * 100}%`, background: dolu }} />
      </div>
      {hal !== "bos" && (
        <p className="mt-3 flex items-start gap-2 font-semibold">
          <TriangleAlert aria-hidden className={`mt-0.5 size-5 shrink-0 ${hal === "dolu" ? "text-kirmizi" : "text-kehribar"}`} />
          {hal === "dolu" ? "Depo doldu. Yeni video yükleyebilmek için eski videoları sil." : "Depo dolmak üzere."}
        </p>
      )}
      {indirme !== null && (
        <p className="mt-3 text-kucuk text-ikincil">
          Yayınlar için son 30 günde depodan yaklaşık {boyutMetni(indirme)} indirildi. Ücretsiz planda aylık sınır {boyutMetni(UCRETSIZ_INDIRME)}; videoları panelde izlemek de buna eklenir.
        </p>
      )}
    </div>
  );
}
