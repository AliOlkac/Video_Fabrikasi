import { TriangleAlert } from "lucide-react";

const RENK = {
  bos: { dolu: "var(--mavi)", iz: "var(--mavi-zemin)" },
  dikkat: { dolu: "var(--kehribar)", iz: "var(--kehribar-zemin)" },
  dolu: { dolu: "var(--kirmizi)", iz: "var(--kirmizi-zemin)" },
};

const boyut = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} GB` : `${Math.round(mb).toLocaleString("tr-TR")} MB`);

/** Video deposunun ne kadarı dolu? Dolmaya yaklaşınca rengi ve yazısı değişir. */
export function DepoGostergesi({ doluMb, toplamMb, adet }: { doluMb: number; toplamMb: number; adet: number }) {
  const oran = Math.min(1, doluMb / toplamMb);
  const hal = oran >= 0.95 ? "dolu" : oran >= 0.8 ? "dikkat" : "bos";
  const { dolu, iz } = RENK[hal];
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-baslik font-extrabold tracking-[-0.018em]">{boyut(doluMb)}</span>
        <span className="text-ikincil">
          / {boyut(toplamMb)} dolu, {adet} video
        </span>
      </p>
      <div
        role="meter"
        aria-label="Video deposunun doluluğu"
        aria-valuemin={0}
        aria-valuemax={Math.round(toplamMb)}
        aria-valuenow={Math.round(doluMb)}
        aria-valuetext={`${boyut(doluMb)} dolu, toplam ${boyut(toplamMb)}`}
        className="mt-3 h-3 overflow-hidden rounded-full"
        style={{ background: iz }}
      >
        <div className={`h-full rounded-full ${doluMb > 0 ? "min-w-1.5" : ""}`} style={{ width: `${oran * 100}%`, background: dolu }} />
      </div>
      {hal !== "bos" && (
        <p className="mt-3 flex items-start gap-2 font-semibold">
          <TriangleAlert aria-hidden className={`mt-0.5 size-5 shrink-0 ${hal === "dolu" ? "text-kirmizi" : "text-kehribar"}`} />
          {hal === "dolu" ? "Depo doldu. Yeni video yükleyebilmek için eski videoları sil." : "Depo dolmak üzere."}
        </p>
      )}
    </div>
  );
}
