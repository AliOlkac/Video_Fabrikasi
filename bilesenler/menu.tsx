"use client";

import { CalendarClock, Clapperboard, LayoutDashboard, Settings, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { ClaudeIkonu, Isaret } from "./ikonlar";

type Oge = { href: string; ad: string; kisa?: string; simge: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }> };

const OGELER: Oge[] = [
  { href: "/", ad: "Masa", simge: LayoutDashboard },
  { href: "/videolar", ad: "Videolar", simge: Clapperboard },
  { href: "/paylasimlar", ad: "Yayın akışı", kisa: "Akış", simge: CalendarClock },
  { href: "/hesaplar", ad: "Hesaplar", simge: UsersRound },
  { href: "/claude", ad: "Claude", simge: ({ className }) => <ClaudeIkonu boyut={24} className={className} /> },
];
const AYARLAR: Oge = { href: "/ayarlar", ad: "Ayarlar", simge: Settings };

function seciliMi(yol: string | null, href: string): boolean {
  if (!yol) return false;
  if (href === "/hesaplar" && yol.startsWith("/kurulum")) return true;
  return href === "/" ? yol === "/" : yol === href || yol.startsWith(`${href}/`);
}

function YanBag({ oge, yol, rozet, className = "" }: { oge: Oge; yol: string | null; rozet?: React.ReactNode; className?: string }) {
  const secili = seciliMi(yol, oge.href);
  return (
    <Link
      href={oge.href}
      aria-current={secili ? "page" : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-[10px] px-3 font-semibold transition-colors ${secili ? "bg-nav-secili text-beyaz" : "text-nav-ikincil hover:text-beyaz"} ${className}`}
    >
      <oge.simge aria-hidden className={`size-[22px] ${secili ? "text-sari" : ""}`} />
      <span className="flex-1">{oge.ad}</span>
      {rozet}
    </Link>
  );
}

function AltBag({ oge, yol, rozet }: { oge: Oge; yol: string | null; rozet?: React.ReactNode }) {
  const secili = seciliMi(yol, oge.href);
  return (
    <Link
      href={oge.href}
      aria-current={secili ? "page" : undefined}
      className={`relative flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 rounded-[12px] text-[0.8125rem] font-semibold ${secili ? "text-beyaz" : "text-nav-ikincil"}`}
    >
      <oge.simge aria-hidden className={`size-6 ${secili ? "text-sari" : ""}`} />
      {oge.kisa ?? oge.ad}
      {rozet && <span className="absolute top-1 left-1/2 ml-1.5 w-max scale-90">{rozet}</span>}
    </Link>
  );
}

const YanIcerik = ({ yol, rozet }: { yol: string | null; rozet: React.ReactNode }) => (
  <>
    {OGELER.map((o) => (
      <YanBag key={o.href} oge={o} yol={yol} rozet={o.href === "/" ? rozet : undefined} />
    ))}
    <YanBag oge={AYARLAR} yol={yol} className="mt-auto" />
  </>
);
const AltIcerik = ({ yol, rozet }: { yol: string | null; rozet: React.ReactNode }) => (
  <>
    {OGELER.map((o) => (
      <AltBag key={o.href} oge={o} yol={yol} rozet={o.href === "/" ? rozet : undefined} />
    ))}
  </>
);

const YanYollu = ({ rozet }: { rozet: React.ReactNode }) => <YanIcerik yol={usePathname()} rozet={rozet} />;
const AltYollu = ({ rozet }: { rozet: React.ReactNode }) => <AltIcerik yol={usePathname()} rozet={rozet} />;

/** Geniş ekranda soldaki koyu menü */
export function YanMenu({ rozet }: { rozet: React.ReactNode }) {
  return (
    <div className="hidden bg-nav lg:block">
      <nav aria-label="Ana menü" className="sticky top-0 flex h-dvh flex-col gap-1 overflow-y-auto px-4 py-[26px] text-nav-metin">
        <Link href="/" className="mb-6 flex items-center gap-3 rounded-[10px] px-3 text-[1.3125rem] leading-[1.05] font-extrabold tracking-[-0.01em]">
          <Isaret />
          <span>
            Video
            <br />
            Fabrikası
          </span>
        </Link>
        <Suspense fallback={<YanIcerik yol={null} rozet={null} />}>
          <YanYollu rozet={rozet} />
        </Suspense>
      </nav>
    </div>
  );
}

/** Telefonda üst çubuk: ad ve ayarlar */
export function UstCubuk() {
  return (
    <header className="flex items-center justify-between bg-nav px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-2.5 text-nav-metin lg:hidden">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 text-orta font-extrabold tracking-[-0.01em]">
        <Isaret boyut={30} />
        Video Fabrikası
      </Link>
      <Link href="/ayarlar" aria-label="Ayarlar" className="grid size-11 place-items-center rounded-[10px] text-nav-ikincil">
        <Settings aria-hidden className="size-6" />
      </Link>
    </header>
  );
}

/** Telefonda altta duran menü */
export function AltMenu({ rozet }: { rozet: React.ReactNode }) {
  return (
    <nav aria-label="Ana menü" className="fixed inset-x-0 bottom-0 z-40 flex gap-1 bg-nav px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden">
      <Suspense fallback={<AltIcerik yol={null} rozet={null} />}>
        <AltYollu rozet={rozet} />
      </Suspense>
    </nav>
  );
}
