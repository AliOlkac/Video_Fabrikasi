import Link from "next/link";
import { io } from "next/cache";
import { ayarOku } from "@/lib/ayarlar";
import { Isaret } from "./ikonlar";

/** Herkese açık metin sayfalarının düzeni */
export function YasalSayfa({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[760px] px-5 py-8 sm:py-12">
      <header>
        <Link href="/giris" className="inline-flex min-h-11 items-center gap-3 text-orta font-extrabold tracking-[-0.01em]">
          <Isaret boyut={32} />
          Video Fabrikası
        </Link>
      </header>
      <main className="mt-9">
        <h1 className="text-[2rem] leading-[1.1] tracking-[-0.022em] sm:text-dev">{baslik}</h1>
        <div className="mt-6 space-y-4 [&_h2]:mt-9 [&_h2]:text-bolum [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6">{children}</div>
      </main>
      <footer className="mt-14 flex flex-wrap gap-x-6 gap-y-2 border-t border-cizgi pt-6 text-kucuk text-ikincil">
        {[
          ["/gizlilik", "Gizlilik"],
          ["/kosullar", "Koşullar"],
          ["/veri-silme", "Veri silme"],
        ].map(([href, ad]) => (
          <Link key={href} href={href!} className="underline underline-offset-4">
            {ad}
          </Link>
        ))}
      </footer>
    </div>
  );
}

/** Ayarlardaki ad ve e-posta. Panel henüz kurulmadıysa sayfa yine açılır. */
export async function sahipBilgisi(): Promise<{ ad: string; eposta: string }> {
  await io();
  try {
    const [ad, eposta] = await Promise.all([ayarOku("sahipAdi"), ayarOku("sahipEposta")]);
    return { ad, eposta };
  } catch {
    return { ad: "", eposta: "" };
  }
}

export function Eposta({ eposta }: { eposta: string }) {
  return (
    <a href={`mailto:${eposta}`} className="bag">
      {eposta}
    </a>
  );
}

export function Iletisim({ ad, eposta }: { ad: string; eposta: string }) {
  return (
    <>
      <h2>İletişim</h2>
      {eposta ? (
        <p>
          Soruların için <Eposta eposta={eposta} /> adresine yazabilirsin.
        </p>
      ) : (
        <p>Soruların için {ad ? `panelin sahibi ${ad} ile` : "panelin sahibiyle"} iletişime geçebilirsin.</p>
      )}
    </>
  );
}

export function DisAdres({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="bag" rel="noreferrer">
      {children}
    </a>
  );
}
