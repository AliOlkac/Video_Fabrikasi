import Link from "next/link";
import type { PaylasimTam } from "@/lib/paylasimlar";
import { okunakliZaman, saat } from "@/lib/zaman";
import { DurumHapi, PlatformDizisi } from "./parcalar";

const sayi = new Intl.NumberFormat("tr-TR");

export function toplamIzlenme(p: PaylasimTam): number {
  return p.hedefler.reduce((t, h) => t + (h.istatistik?.izlenme ?? 0), 0);
}

/**
 * Yayın akışındaki bir satır: saat, marka çizgisi, başlık, platformlar ya da durum.
 * Günlere ayrılmamış listelerde `simdi` verilir, satırın altına günü de yazılır.
 */
export function YayinSatiri({ an, paylasim: p, dilim, simdi }: { an: Date | null; paylasim: PaylasimTam; dilim: string; simdi?: Date }) {
  const izlenme = toplamIzlenme(p);
  const alt = [an && simdi ? okunakliZaman(an, dilim, simdi).replace(/ [^ ]+$/, "") : null, p.marka?.ad, p.genel === "yayinda" && izlenme > 0 ? `${sayi.format(izlenme)} görüntülenme` : null]
    .filter(Boolean)
    .join(" · ");
  const sakin = p.genel === "planlandi" || p.genel === "yayinda";
  return (
    <li>
      <Link
        href={`/paylasimlar/${p.id}`}
        className="grid grid-cols-[62px_5px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 px-4 py-4 transition-colors hover:bg-yuzey-2 sm:grid-cols-[78px_5px_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5"
      >
        {an ? (
          <time dateTime={an.toISOString()} className="rakam text-[1.3rem] leading-none sm:text-[1.5625rem]">
            {saat(an, dilim)}
          </time>
        ) : (
          <span className="text-kucuk font-bold">Hemen</span>
        )}
        <span aria-hidden className="h-11 rounded-full" style={{ background: p.marka?.renk ?? "var(--cizgi-koyu)" }} />
        <span className="min-w-0">
          <span className="line-clamp-2 font-bold break-words sm:line-clamp-1">{p.ad}</span>
          {alt && <span className="block truncate text-kucuk text-ikincil">{alt}</span>}
        </span>
        <span className="col-start-3 flex flex-wrap items-center gap-2 sm:col-start-auto sm:justify-end">
          {(!sakin || p.genel === "yayinda") && <DurumHapi durum={p.genel} />}
          <PlatformDizisi platformlar={p.hedefler.filter((h) => h.durum !== "iptal").map((h) => h.platform)} boyut={24} />
        </span>
      </Link>
    </li>
  );
}
