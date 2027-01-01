"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Kendi içinde kayan metin alanı. Sonu görünene kadar altında "Devamı var" yazar; onaylanan metnin gizli kalan yeri olmaz. */
export function KayanMetin({ ad, children }: { ad: string; children: React.ReactNode }) {
  const alan = useRef<HTMLDivElement>(null);
  const [devam, setDevam] = useState(false);
  useEffect(() => {
    const a = alan.current!;
    const bak = () => setDevam(a.scrollHeight - a.scrollTop - a.clientHeight > 12);
    const g = new ResizeObserver(bak);
    g.observe(a);
    g.observe(a.firstElementChild!);
    a.addEventListener("scroll", bak, { passive: true });
    return () => {
      g.disconnect();
      a.removeEventListener("scroll", bak);
    };
  }, []);
  return (
    <div className="absolute inset-0 overflow-hidden rounded-[14px] border border-cizgi bg-yuzey text-metin has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--odak)]">
      <div ref={alan} role="region" aria-label={ad} tabIndex={0} className="h-full overflow-y-auto p-5 outline-none">
        <div>{children}</div>
      </div>
      {devam && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => alan.current?.scrollBy({ top: alan.current.clientHeight * 0.8, behavior: "smooth" })}
          className="absolute inset-x-0 bottom-0 flex min-h-11 items-center justify-center gap-1.5 border-t border-cizgi bg-yuzey-2 text-kucuk font-bold"
        >
          Devamı var
          <ChevronDown aria-hidden className="size-5" />
        </button>
      )}
    </div>
  );
}
