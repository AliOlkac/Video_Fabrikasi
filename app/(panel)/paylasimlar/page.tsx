import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Canli } from "@/bilesenler/canli";
import { DugmeBag } from "@/bilesenler/dugme";
import { BosDurum, SayfaBasligi } from "@/bilesenler/parcalar";
import { Sayfalar, Suzgec } from "@/bilesenler/suzgec";
import { YayinSatiri } from "@/bilesenler/yayin-satiri";
import { ayarOku } from "@/lib/ayarlar";
import { markalariGetir } from "@/lib/markalar";
import { yayinAni } from "@/lib/masa";
import { paylasimlariGetir, type PaylasimTam } from "@/lib/paylasimlar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { gunAdi, yerelGun } from "@/lib/zaman";

export const metadata: Metadata = { title: "Yayın akışı" };

const SAYFA_BOYU = 40;

type Sorgu = Promise<{ gorunum?: string; marka?: string; sayfa?: string }>;

export default async function YayinAkisi({ searchParams }: { searchParams: Sorgu }) {
  await yoneticiGerekli();
  const q = await searchParams;
  const gecmis = q.gorunum === "gecmis";
  const sayfa = Math.max(1, Math.min(500, Number(q.sayfa) || 1));
  const [dilim, markalar] = await Promise.all([ayarOku("saatDilimi"), markalariGetir()]);
  const markaId = markalar.some((m) => m.id === q.marka) ? q.marka : undefined;

  let liste: PaylasimTam[];
  let dahaVar = false;
  if (gecmis) {
    liste = await paylasimlariGetir({ gorunum: "gecmis", markaId, sinir: SAYFA_BOYU + 1, atla: (sayfa - 1) * SAYFA_BOYU });
    dahaVar = liste.length > SAYFA_BOYU;
    liste = liste.slice(0, SAYFA_BOYU);
  } else {
    const [planli, bekleyen] = await Promise.all([paylasimlariGetir({ gorunum: "planli", markaId, sinir: 150 }), paylasimlariGetir({ gorunum: "bekleyen", markaId, sinir: 100 })]);
    liste = [...planli, ...bekleyen.filter((p) => p.durum === "onay_bekliyor")];
  }

  const simdi = new Date();
  const saatsiz = gecmis ? [] : liste.filter((p) => p.durum === "onay_bekliyor" && !p.zaman);
  const gunler = new Map<string, PaylasimTam[]>();
  for (const p of liste.filter((x) => !saatsiz.includes(x)).sort((a, b) => (yayinAni(a).getTime() - yayinAni(b).getTime()) * (gecmis ? -1 : 1))) {
    const gun = yerelGun(yayinAni(p), dilim);
    gunler.set(gun, [...(gunler.get(gun) ?? []), p]);
  }
  const bag = (y: { gorunum?: string; marka?: string; sayfa?: number }) => {
    const u = new URLSearchParams();
    if (y.gorunum) u.set("gorunum", y.gorunum);
    if (y.marka) u.set("marka", y.marka);
    if (y.sayfa && y.sayfa > 1) u.set("sayfa", String(y.sayfa));
    return `/paylasimlar${u.size ? `?${u}` : ""}`;
  };
  const gorunum = gecmis ? "gecmis" : undefined;
  const bugun = yerelGun(simdi, dilim);
  const yarin = yerelGun(new Date(simdi.getTime() + 86_400_000), dilim);
  const gunYazi = (gun: string, p: PaylasimTam) => `${gun === bugun ? "Bugün, " : gun === yarin ? "Yarın, " : ""}${gunAdi(yayinAni(p), dilim)}`;

  return (
    <>
      <Canli surekli={liste.some((p) => ["yayinlaniyor", "sirada"].includes(p.genel))} />
      <SayfaBasligi baslik="Yayın akışı" alt="Hangi video, hangi hesapta, ne zaman.">
        <DugmeBag href="/paylasimlar/yeni">
          <Plus aria-hidden className="size-5" />
          Yeni paylaşım
        </DugmeBag>
      </SayfaBasligi>

      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <nav aria-label="Zaman" className="inline-flex rounded-alan border border-cizgi bg-yuzey p-1">
          <Sekme href={bag({ marka: markaId })} secili={!gecmis}>
            Yaklaşan
          </Sekme>
          <Sekme href={bag({ gorunum: "gecmis", marka: markaId })} secili={gecmis}>
            Geçmiş
          </Sekme>
        </nav>
        {markalar.length > 1 && (
          <Suzgec
            ad="Marka"
            secenekler={[
              { href: bag({ gorunum }), ad: "Bütün markalar", secili: !markaId },
              ...markalar.map((m) => ({ href: bag({ gorunum, marka: m.id }), ad: m.ad, renk: m.renk, secili: markaId === m.id })),
            ]}
          />
        )}
      </div>

      {liste.length === 0 && (
        <BosDurum baslik={gecmis ? "Henüz yayınlanan video yok" : "Planlı yayın yok"} eylem={!gecmis && <DugmeBag href="/paylasimlar/yeni">Yeni paylaşım hazırla</DugmeBag>}>
          {gecmis
            ? "İlk yayının çıkınca burada izlenme sayılarıyla birlikte görünecek."
            : 'Claude\'a bir video verip "bunu yarın akşam paylaşmak istiyorum" demen yeterli. İstersen buradan kendin de hazırlayabilirsin.'}
        </BosDurum>
      )}

      {saatsiz.length > 0 && (
        <Gun baslik="Onayladığın an çıkacaklar">
          {saatsiz.map((p) => (
            <YayinSatiri key={p.id} an={null} paylasim={p} dilim={dilim} />
          ))}
        </Gun>
      )}
      {[...gunler].map(([gun, ogeler]) => (
        <Gun key={gun} baslik={gunYazi(gun, ogeler[0]!)}>
          {ogeler.map((p) => (
            <YayinSatiri key={p.id} an={yayinAni(p)} paylasim={p} dilim={dilim} />
          ))}
        </Gun>
      ))}

      {gecmis && <Sayfalar onceki={sayfa > 1 ? bag({ gorunum, marka: markaId, sayfa: sayfa - 1 }) : undefined} sonraki={dahaVar ? bag({ gorunum, marka: markaId, sayfa: sayfa + 1 }) : undefined} />}
    </>
  );
}

function Gun({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2.5 text-orta">{baslik}</h2>
      <ul className="kart satirlar overflow-hidden">{children}</ul>
    </section>
  );
}

function Sekme({ href, secili, children }: { href: string; secili: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={secili ? "page" : undefined}
      className={`inline-flex min-h-11 items-center rounded-[9px] px-5 font-bold ${secili ? "bg-ana text-ana-metin" : "text-ikincil hover:text-metin"}`}
    >
      {children}
    </Link>
  );
}
