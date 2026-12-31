import { count, eq } from "drizzle-orm";
import { cache, Suspense } from "react";
import { BildirimSaglayici } from "@/bilesenler/bildirim";
import { AltMenu, UstCubuk, YanMenu } from "@/bilesenler/menu";
import { YuklemeSaglayici } from "@/bilesenler/yukleme";
import { sema, veritabani } from "@/lib/db/baglanti";
import { yoneticiMi } from "@/lib/yonetici";

const onaySayisi = cache(async () => {
  if (!(await yoneticiMi())) return 0;
  const db = await veritabani();
  const [s] = await db.select({ sayi: count() }).from(sema.paylasimlar).where(eq(sema.paylasimlar.durum, "onay_bekliyor"));
  return s?.sayi ?? 0;
});

async function OnayRozeti() {
  // Menü her sayfada durur; sayı alınamazsa sayfa yine açılmalı.
  const sayi = await onaySayisi().catch(() => 0);
  if (sayi === 0) return null;
  return (
    <span className="inline-block rounded-full bg-sari px-2.5 py-px text-[0.875rem] font-extrabold whitespace-nowrap text-murekkep">
      {sayi}
      <span className="sr-only"> paylaşım onay bekliyor</span>
    </span>
  );
}

export default function PanelDuzeni({ children }: { children: React.ReactNode }) {
  const rozet = (
    <Suspense fallback={null}>
      <OnayRozeti />
    </Suspense>
  );
  return (
    <BildirimSaglayici>
      <YuklemeSaglayici>
        <a href="#icerik" className="sr-only z-50 rounded-alan bg-sari px-5 py-3 font-bold text-murekkep focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          İçeriğe geç
        </a>
        <div className="min-h-dvh lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
          <YanMenu rozet={rozet} />
          <div className="min-w-0">
            <UstCubuk />
            <main id="icerik" tabIndex={-1} className="alt-bosluk mx-auto max-w-[1160px] px-4 pt-7 outline-none sm:px-7 lg:mx-0 lg:px-11 lg:pt-[38px] lg:pb-16">
              {children}
            </main>
          </div>
        </div>
        <AltMenu rozet={rozet} />
      </YuklemeSaglayici>
    </BildirimSaglayici>
  );
}
