import { ArrowLeftRight, Check, X } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DugmeBag } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { ClaudeIkonu, Isaret } from "@/bilesenler/ikonlar";
import { Uyari } from "@/bilesenler/parcalar";
import { CLAUDE_YAPABILIR, CLAUDE_YAPAMAZ } from "@/lib/claude-yetkileri";
import { istekAdresi } from "@/lib/adres";
import { yerelMi } from "@/lib/mcp/istemciler";
import { talebiMuhurle, yetkiTalebiniOku } from "@/lib/mcp/yetki";
import { yoneticiGerekli } from "@/lib/yonetici";
import { karariBildir } from "./eylem";

export const metadata: Metadata = { title: "Claude'a izin ver" };

/** Claude'daki "Bağlan" düğmesi yöneticiyi buraya getirir. */
export default async function IzinSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await yoneticiGerekli();
  const sonuc = await yetkiTalebiniOku(await searchParams, await istekAdresi());
  if (sonuc.tur === "geri") redirect(sonuc.adres);

  if (sonuc.tur === "hata") {
    return (
      <Cerceve>
        <h1 className="text-baslik">Bağlantı kurulamadı</h1>
        <p className="mt-3 text-ikincil">{sonuc.mesaj}</p>
        <div className="mt-7">
          <DugmeBag href="/claude">Bağlama adımlarını aç</DugmeBag>
        </div>
      </Cerceve>
    );
  }

  const { talep } = sonuc;
  const yerel = yerelMi(talep.donus);
  return (
    <Cerceve>
      <div className="mb-6 flex items-center gap-4">
        <span className="grid size-14 place-items-center rounded-[16px] bg-yuzey-2 text-[#d97757] ring-1 ring-cizgi ring-inset">
          <ClaudeIkonu boyut={30} />
        </span>
        <ArrowLeftRight aria-hidden className="size-6 text-ikincil" />
        <Isaret boyut={56} />
      </div>
      <h1 className="text-baslik">{talep.istemci.ad} bu paneli kullanmak istiyor</h1>
      <p className="mt-2 text-ikincil">
        İzin verirsen {yerel ? "bilgisayarındaki programa" : `${new URL(talep.donus).hostname} adresine`} dönülür. İzni istediğin zaman Claude sayfasından geri alabilirsin.
      </p>
      <Liste baslik="Yapabilecekleri" maddeler={CLAUDE_YAPABILIR} var />
      <Liste baslik="Yapamayacakları" maddeler={CLAUDE_YAPAMAZ} />
      <div className="mt-6">
        <Uyari ton="uyari" baslik="Bağlantıyı az önce sen başlattıysan izin ver">
          {yerel ? "Bu istek bu bilgisayardaki bir programdan geldi. " : ""}
          Sana gönderilen bir bağlantıya tıklayarak geldiysen vazgeç; başkası paneline bağlanmaya çalışıyor olabilir.
        </Uyari>
      </div>
      <EylemFormu eylem={karariBildir} gizli={{ talep: talebiMuhurle(talep) }} className="mt-7">
        <div className="flex flex-wrap gap-2.5">
          <GonderDugmesi name="karar" value="izin" bekleyen="Bağlanıyor" className="flex-1 basis-[200px]">
            İzin ver
          </GonderDugmesi>
          <GonderDugmesi name="karar" value="vazgec" tur="cerceve" bekleyen="Dönülüyor">
            Vazgeç
          </GonderDugmesi>
        </div>
      </EylemFormu>
    </Cerceve>
  );
}

function Cerceve({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[560px] rounded-buyuk border border-cizgi bg-yuzey p-6 sm:p-9">{children}</div>
    </main>
  );
}

function Liste({ baslik, maddeler, var: olumlu = false }: { baslik: string; maddeler: readonly string[]; var?: boolean }) {
  return (
    <section className="mt-6">
      <h2 className="text-orta">{baslik}</h2>
      <ul className="mt-2.5 space-y-2">
        {maddeler.map((m) => (
          <li key={m} className="flex items-start gap-3">
            {olumlu ? <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-yesil" strokeWidth={3} /> : <X aria-hidden className="mt-0.5 size-5 shrink-0 text-ikincil" strokeWidth={3} />}
            {m}
          </li>
        ))}
      </ul>
    </section>
  );
}
