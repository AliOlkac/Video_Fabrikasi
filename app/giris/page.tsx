import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Isaret, PlatformIkonu } from "@/bilesenler/ikonlar";
import { Etiket, Iskelet } from "@/bilesenler/parcalar";
import { guvenliYol } from "@/lib/adres";
import { ortamEksikleri, type OrtamEksigi } from "@/lib/ortam";
import { PLATFORMLAR } from "@/lib/platformlar/tipler";
import { yoneticiMi } from "@/lib/yonetici";
import { girisYap } from "./eylem";

export const metadata: Metadata = { title: "Giriş", robots: { index: true, follow: true } };

type Sorgu = Promise<Record<string, string | string[] | undefined>>;

/** Aynı zamanda panelin herkese açık tanıtım sayfası: Google, TikTok ve Meta uygulama kaydında bu adres verilir. */
export default function Giris({ searchParams }: { searchParams: Sorgu }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[1.05fr_1fr]">
      <div className="flex flex-col justify-between gap-10 bg-nav px-6 py-9 text-nav-metin sm:px-12 lg:p-14">
        <p className="flex items-center gap-3 text-orta font-extrabold tracking-[-0.01em]">
          <Isaret boyut={38} />
          Video Fabrikası
        </p>
        <div>
          <h1 className="max-w-[15ch] text-[2.25rem] leading-[1.06] tracking-[-0.024em] sm:text-[3.25rem]">Videolarını onayla, gerisi yayında.</h1>
          <p className="mt-4 max-w-[46ch] text-nav-ikincil">Hazır videoların açıklamalarıyla birlikte önüne gelir. Onayladığın an ya da seçtiğin saatte kendi hesaplarında yayınlanır.</p>
          <div className="mt-6 flex gap-2.5">
            <span className="sr-only">Yayın yapılan yerler: YouTube, TikTok, Instagram, Facebook</span>
            {PLATFORMLAR.map((p) => (
              <PlatformIkonu key={p} platform={p} boyut={38} />
            ))}
          </div>
        </div>
        <p className="hidden gap-5 text-kucuk text-nav-ikincil lg:flex">
          <AltBaglar />
        </p>
      </div>
      <main className="flex flex-1 flex-col justify-center px-6 py-10 sm:px-12 lg:p-14">
        <div className="w-full max-w-[440px]">
          <Suspense fallback={<Iskelet className="h-56" />}>
            <GirisAlani searchParams={searchParams} />
          </Suspense>
        </div>
      </main>
      <p className="flex gap-5 px-6 pb-8 text-kucuk text-ikincil sm:px-12 lg:hidden">
        <AltBaglar />
      </p>
    </div>
  );
}

function AltBaglar() {
  return (
    <>
      <Link href="/gizlilik" className="underline underline-offset-4">
        Gizlilik
      </Link>
      <Link href="/kosullar" className="underline underline-offset-4">
        Koşullar
      </Link>
      <Link href="/veri-silme" className="underline underline-offset-4">
        Veri silme
      </Link>
    </>
  );
}

async function GirisAlani({ searchParams }: { searchParams: Sorgu }) {
  const sonra = guvenliYol((await searchParams).sonra);
  if (await yoneticiMi()) redirect(sonra);
  const eksikler = ortamEksikleri();
  if (eksikler.length) return <EksikAyarlar eksikler={eksikler} />;
  return (
    <>
      <h2 className="text-baslik">Yönetici girişi</h2>
      <EylemFormu eylem={girisYap} gizli={{ sonra }} className="mt-6">
        <Etiket id="sifre">Şifre</Etiket>
        <input id="sifre" name="sifre" type="password" autoComplete="current-password" required autoFocus className="alan" />
        <GonderDugmesi className="mt-4 w-full" bekleyen="Giriliyor">
          Giriş yap
        </GonderDugmesi>
      </EylemFormu>
    </>
  );
}

function EksikAyarlar({ eksikler }: { eksikler: OrtamEksigi[] }) {
  return (
    <>
      <h2 className="text-baslik">Kurulum bitmek üzere</h2>
      <p className="mt-2 text-ikincil">Panel çalışıyor, ama açılması için Vercel&apos;deki projende şunlar eksik:</p>
      <ul className="kart satirlar mt-5">
        {eksikler.map((e) => (
          <li key={e.ad} className="p-4">
            <code className="font-mono font-bold">{e.ad}</code>
            <p className="text-kucuk text-ikincil">{e.neden}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-ikincil">
        Vercel&apos;de <b>Settings → Environment Variables</b> bölümünden ekle, sonra <b>Deployments</b> sayfasında <b>Redeploy</b> de. Bu sayfa kendiliğinden giriş ekranına döner.
      </p>
    </>
  );
}
