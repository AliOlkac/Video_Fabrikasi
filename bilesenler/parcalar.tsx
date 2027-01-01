import { ArrowLeft, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { GENEL_DURUM_ADI, HEDEF_DURUM_ADI, type GenelDurum } from "@/lib/paylasim-durumu";
import type { HedefDurumu } from "@/lib/db/sema";
import type { Platform } from "@/lib/platformlar/tipler";
import { PLATFORM_ADI } from "@/lib/platformlar/tipler";
import { PlatformIkonu } from "./ikonlar";
import { ProfilResmi } from "./profil-resmi";

/* ---- Sayfa düzeni ---- */

export function SayfaBasligi(p: { baslik: string; alt?: React.ReactNode; geri?: { href: string; ad: string }; simge?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1 basis-[320px]">
        {p.geri && (
          <Link href={p.geri.href} className="mb-3 -ml-2 inline-flex min-h-11 items-center gap-2 rounded-alan px-2 font-semibold text-ikincil hover:text-metin">
            <ArrowLeft aria-hidden className="size-5" />
            {p.geri.ad}
          </Link>
        )}
        <div className="flex items-center gap-5">
          {p.simge}
          <div className="min-w-0">
            <h1 className="text-[2rem] leading-[1.1] tracking-[-0.022em] break-words sm:text-dev">{p.baslik}</h1>
            {p.alt && <p className="mt-2 max-w-[62ch] text-ikincil">{p.alt}</p>}
          </div>
        </div>
      </div>
      {p.children && <div className="flex flex-wrap gap-2.5">{p.children}</div>}
    </header>
  );
}

export function Bolum(p: { id?: string; baslik: string; alt?: React.ReactNode; sag?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={p.id} className={p.className ?? "mt-10"}>
      <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 pb-1">
          <h2 className="text-bolum">{p.baslik}</h2>
          {p.alt && <p className="mt-1 max-w-[62ch] text-ikincil">{p.alt}</p>}
        </div>
        {p.sag}
      </div>
      {p.children}
    </section>
  );
}

export function BosDurum(p: { baslik: string; children?: React.ReactNode; eylem?: React.ReactNode }) {
  return (
    <div className="rounded-kart border-2 border-dashed border-cizgi px-6 py-12 text-center">
      <h2 className="text-bolum">{p.baslik}</h2>
      {p.children && <div className="mx-auto mt-2 max-w-[52ch] text-ikincil">{p.children}</div>}
      {p.eylem && <div className="mt-6 flex flex-wrap justify-center gap-2.5">{p.eylem}</div>}
    </div>
  );
}

/* ---- Küçük parçalar ---- */

export type Ton = "gri" | "yesil" | "kirmizi" | "mavi" | "kehribar";
const TON: Record<Ton, string> = {
  gri: "bg-yuzey-2 text-ikincil ring-1 ring-inset ring-cizgi",
  yesil: "bg-yesil-zemin text-yesil",
  kirmizi: "bg-kirmizi-zemin text-kirmizi",
  mavi: "bg-mavi-zemin text-mavi",
  kehribar: "bg-kehribar-zemin text-kehribar",
};

export function Hap({ ton = "gri", children }: { ton?: Ton; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-kucuk font-bold whitespace-nowrap ${TON[ton]}`}>{children}</span>;
}

const GENEL_TON: Record<GenelDurum, Ton> = {
  taslak: "gri",
  onay_bekliyor: "kehribar",
  duzeltme: "mavi",
  onaylandi: "gri",
  iptal: "gri",
  planlandi: "gri",
  sirada: "mavi",
  yayinlaniyor: "mavi",
  sorunlu: "kirmizi",
  senden_bekleniyor: "kehribar",
  yayinda: "yesil",
};

export function DurumHapi({ durum }: { durum: GenelDurum }) {
  return <Hap ton={GENEL_TON[durum]}>{GENEL_DURUM_ADI[durum]}</Hap>;
}

const HEDEF_TON: Record<HedefDurumu, Ton> = {
  bekliyor: "gri",
  yayinlaniyor: "mavi",
  yayinda: "yesil",
  gelen_kutusunda: "kehribar",
  elle_bekliyor: "kehribar",
  hata: "kirmizi",
  belirsiz: "kirmizi",
  iptal: "gri",
};

export function HedefHapi({ durum }: { durum: HedefDurumu }) {
  return <Hap ton={HEDEF_TON[durum]}>{HEDEF_DURUM_ADI[durum]}</Hap>;
}

export function Uyari({ ton = "bilgi", baslik, children }: { ton?: "bilgi" | "uyari"; baslik?: string; children?: React.ReactNode }) {
  const Simge = ton === "uyari" ? TriangleAlert : Info;
  return (
    <div className={`flex gap-3 rounded-alan p-4 ${ton === "uyari" ? "bg-kehribar-zemin" : "bg-mavi-zemin"}`}>
      <Simge aria-hidden className={`mt-0.5 size-5 shrink-0 ${ton === "uyari" ? "text-kehribar" : "text-mavi"}`} />
      <div className="min-w-0">
        {baslik && <p className="font-bold">{baslik}</p>}
        {children && <div className={baslik ? "mt-0.5" : ""}>{children}</div>}
      </div>
    </div>
  );
}

/** Profil resmi yüklenmezse altındaki baş harf görünür. */
export function Avatar({ ad, resim, boyut = 44, renk }: { ad: string; resim?: string | null; boyut?: number; renk?: string | null }) {
  const harf = ad.replace(/^@/, "").trim().charAt(0).toLocaleUpperCase("tr") || "?";
  return (
    <span
      aria-hidden
      className="relative grid shrink-0 place-items-center overflow-hidden rounded-full font-extrabold text-murekkep"
      style={{ width: boyut, height: boyut, fontSize: boyut * 0.44, background: renk ?? "#c9d1da" }}
    >
      {harf}
      {resim && <ProfilResmi key={resim} adres={resim} />}
    </span>
  );
}

/** Köşesinde platform simgesi duran profil resmi */
export function HesapResmi({
  hesap,
  boyut = 46,
  renk,
  zemin = "yuzey",
}: {
  hesap: { platform: Platform; ad: string; resimUrl: string | null };
  boyut?: number;
  renk?: string | null;
  zemin?: "yuzey" | "zemin";
}) {
  return (
    <span className="relative shrink-0">
      <Avatar ad={hesap.ad} resim={hesap.resimUrl} renk={renk} boyut={boyut} />
      <span className={`absolute -right-1.5 -bottom-1 grid rounded-[30%] ring-2 ${zemin === "zemin" ? "ring-zemin" : "ring-yuzey"}`}>
        <PlatformIkonu platform={hesap.platform} boyut={Math.round(boyut * 0.46)} />
      </span>
    </span>
  );
}

/** Platform simgesi ve hesabın adı yan yana */
export function HesapAdi({ hesap, boyut = 26 }: { hesap: { platform: Platform; ad: string; kullaniciAdi?: string | null }; boyut?: number }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2 font-semibold">
      <PlatformIkonu platform={hesap.platform} boyut={boyut} />
      <span className="sr-only">{PLATFORM_ADI[hesap.platform]}: </span>
      <span className="truncate">{hesap.kullaniciAdi ?? hesap.ad}</span>
    </span>
  );
}

export function PlatformDizisi({ platformlar, boyut = 26 }: { platformlar: Platform[]; boyut?: number }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      <span className="sr-only">{platformlar.map((p) => PLATFORM_ADI[p]).join(", ")}</span>
      {platformlar.map((p, i) => (
        <PlatformIkonu key={`${p}${i}`} platform={p} boyut={boyut} />
      ))}
    </span>
  );
}

/** Videonun küçük görüntüsü. Kapak yoksa marka renginde bir yer tutucu çizilir. */
export function Kapak(p: { video: { ad: string; kapakUrl: string | null; genislik?: number | null; yukseklik?: number | null }; renk?: string | null; className?: string }) {
  return (
    <span className={`relative block overflow-hidden rounded-[10px] bg-murekkep ${p.className ?? "h-[74px] w-[42px]"}`}>
      {p.video.kapakUrl ? (
        <img src={p.video.kapakUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center" style={{ background: `linear-gradient(168deg, ${p.renk ?? "#3b4452"} 0 54%, #14171d 54.4%)` }}>
          <svg aria-hidden viewBox="0 0 24 24" className="w-[38%] max-w-11 fill-beyaz drop-shadow">
            <path d="M8 5.600c0-.9 1-1.400 1.700-.9l8.800 6.400c.6.4.6 1.300 0 1.700l-8.800 6.500c-.7.500-1.700 0-1.700-.9z" />
          </svg>
        </span>
      )}
    </span>
  );
}

/* ---- Form alanları ---- */

export function Etiket(p: { id: string; children: React.ReactNode; yardim?: React.ReactNode; sag?: React.ReactNode }) {
  return (
    <div className="mb-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={p.id} className="font-bold">
          {p.children}
        </label>
        {p.sag}
      </div>
      {p.yardim && (
        <p id={`${p.id}-yardim`} className="mt-0.5 text-kucuk text-ikincil">
          {p.yardim}
        </p>
      )}
    </div>
  );
}

/* ---- Beklerken ---- */

export function Iskelet({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`nabiz rounded-kart bg-cizgi ${className}`} />;
}
