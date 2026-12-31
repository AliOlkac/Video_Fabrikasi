import Link from "next/link";

/** Sayfa üstündeki süzgeçler: hap biçiminde bağlantılar */
export function Suzgec({ ad, secenekler }: { ad: string; secenekler: { href: string; ad: string; secili: boolean; renk?: string }[] }) {
  return (
    <nav aria-label={ad} className="flex flex-wrap gap-2">
      {secenekler.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={s.secili ? "true" : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-kucuk font-bold ring-inset ${s.secili ? "bg-yuzey ring-2 ring-metin" : "text-ikincil ring-1 ring-cizgi hover:text-metin hover:ring-cizgi-koyu"}`}
        >
          {s.renk && <span aria-hidden className="size-3 rounded-full" style={{ background: s.renk }} />}
          {s.ad}
        </Link>
      ))}
    </nav>
  );
}

/** Alt sayfalar arasında geçiş */
export function Sayfalar({ onceki, sonraki }: { onceki?: string; sonraki?: string }) {
  if (!onceki && !sonraki) return null;
  const sinif = "inline-flex min-h-12 items-center rounded-alan border-2 border-cizgi-koyu bg-yuzey px-5 font-bold hover:border-metin";
  return (
    <nav aria-label="Sayfalar" className="mt-8 flex justify-between gap-3">
      {onceki ? (
        <Link href={onceki} className={sinif}>
          Daha yeni
        </Link>
      ) : (
        <span />
      )}
      {sonraki && (
        <Link href={sonraki} className={sinif}>
          Daha eski
        </Link>
      )}
    </nav>
  );
}
