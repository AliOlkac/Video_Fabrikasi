import { ArrowUpRight, Check, KeyRound, X } from "lucide-react";
import type { Metadata } from "next";
import { Acilir, Adim, AdimListesi, KopyaSatiri, Yazi } from "@/bilesenler/adimlar";
import { dugmeSinifi } from "@/bilesenler/dugme";
import { ClaudeIkonu } from "@/bilesenler/ikonlar";
import { Kopyala } from "@/bilesenler/kopyala";
import { Bolum, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { panelAdresi } from "@/lib/adres";
import { ayarOku } from "@/lib/ayarlar";
import { CLAUDE_YAPABILIR, CLAUDE_YAPAMAZ } from "@/lib/claude-yetkileri";
import { mcpAdresi } from "@/lib/mcp/adres";
import { claudeBaglantilari, type ClaudeBaglantisi } from "@/lib/mcp/jetonlar";
import { sonOlaylar } from "@/lib/olay";
import { yoneticiGerekli } from "@/lib/yonetici";
import { buyukBasla, cumledeZaman, okunakliZaman } from "@/lib/zaman";
import { AnahtarFormu } from "./anahtar-formu";
import { baglantiyiKapat } from "./eylemler";

export const metadata: Metadata = { title: "Claude" };

const ORNEKLER = [
  "Video Fabrikası panelimin durumuna bak, bugün ne yapmam gerekiyor?",
  "Şu videoyu panele ekle, dört hesabım için metinlerini yaz; yarın akşam 19:30 için hazırla, onayıma gönder.",
  "Onay bekleyen paylaşımın YouTube başlığını daha merak uyandırıcı yap.",
  "Son 30 günde en çok ne izlendi? Sıradaki üç video için buna göre öneri ver.",
];

export default async function ClaudeSayfasi() {
  await yoneticiGerekli();
  const [adres, baglantilar, olaylar, dilim] = await Promise.all([panelAdresi(), claudeBaglantilari(), sonOlaylar(12, "claude"), ayarOku("saatDilimi")]);
  const simdi = new Date();
  const mcp = mcpAdresi(adres);
  const bagli = baglantilar.length > 0;
  const acmaAdresi = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent("Video Fabrikası")}&connectorUrl=${encodeURIComponent(mcp)}`;

  const adimlar = (
    <AdimListesi>
      <Adim no={1} baslik="Paneli Claude'a tanıt">
        <p>
          Düğme Claude&apos;u açar, panelin adını ve adresini kendisi doldurur. Açılan pencerede <Yazi>Add</Yazi> de.
        </p>
        <a href={acmaAdresi} target="_blank" rel="noreferrer" className={dugmeSinifi()}>
          <ClaudeIkonu boyut={20} />
          Claude&apos;da aç
          <ArrowUpRight aria-hidden className="size-[18px]" />
        </a>
        <Acilir baslik="Pencere açılmadıysa elle ekle">
          <p>
            Claude&apos;da <Yazi>Customize</Yazi> &gt; <Yazi>Connectors</Yazi> sayfasında artı düğmesine, sonra <Yazi>Add custom connector</Yazi> seçeneğine bas ve bu adresi yapıştır:
          </p>
          <KopyaSatiri ad="Remote MCP server URL" deger={mcp} />
        </Acilir>
      </Adim>
      <Adim no={2} baslik="İzin ver">
        <p>
          <Yazi>Connect</Yazi> düğmesine basınca bu panel açılır. <b>İzin ver</b> de, Claude&apos;a kendiliğinden dönersin.
        </p>
      </Adim>
      <Adim no={3} baslik="Dene">
        <p>Yeni bir sohbet aç ve şunu yaz. Claude panelin adını duyunca bağlantıyı kullanır; ilk seferde her araç için senden izin isteyebilir.</p>
        <Ornek metin={ORNEKLER[0]!} />
      </Adim>
    </AdimListesi>
  );

  return (
    <div className="max-w-[860px]">
      <SayfaBasligi baslik="Claude" alt="Claude videoyu ekler, metinleri yazar, saat önerir. Sen onaylarsın." />

      {!adres.startsWith("https://") && (
        <div className="mb-5">
          <Uyari ton="uyari" baslik="Panel şu anda kendi bilgisayarında açık">
            Claude&apos;un web ve telefon uygulaması bu adrese ulaşamaz. Bağlantıyı panelin canlı adresinden kur.
          </Uyari>
        </div>
      )}

      {bagli ? (
        <Bolum className="" baslik="Bağlantılar">
          <ul className="kart satirlar">
            {baglantilar.map((b) => (
              <Baglanti key={b.id} b={b} dilim={dilim} simdi={simdi} />
            ))}
          </ul>
        </Bolum>
      ) : (
        adimlar
      )}

      <Bolum baslik="Şöyle diyebilirsin">
        <ul className="space-y-2.5">
          {ORNEKLER.slice(bagli ? 0 : 1).map((o) => (
            <li key={o}>
              <Ornek metin={o} />
            </li>
          ))}
        </ul>
      </Bolum>

      <Bolum baslik="Yetkileri">
        <div className="kart grid gap-x-10 gap-y-7 p-5 sm:grid-cols-2 sm:p-7">
          <Yetki baslik="Yapabilir" maddeler={CLAUDE_YAPABILIR} olumlu />
          <Yetki baslik="Yapamaz" maddeler={CLAUDE_YAPAMAZ} />
        </div>
      </Bolum>

      {olaylar.length > 0 && (
        <Bolum baslik="Son yaptıkları">
          <ul className="kart satirlar">
            {olaylar.map((o) => (
              <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-0.5 px-5 py-3.5">
                <span className="min-w-0">{o.metin}</span>
                <span className="text-kucuk whitespace-nowrap text-ikincil">{okunakliZaman(o.zaman, dilim, simdi)}</span>
              </li>
            ))}
          </ul>
        </Bolum>
      )}

      <Bolum baslik="Daha rahat kullanmak için">
        <div className="space-y-2.5">
          {bagli && (
            <Acilir baslik="Başka bir Claude'u da bağla">
              <div className="pt-2">{adimlar}</div>
            </Acilir>
          )}
          <Acilir baslik="Claude her seferinde izin soruyorsa">
            <p>
              Claude&apos;da <Yazi>Customize</Yazi> &gt; <Yazi>Connectors</Yazi> &gt; <b>Video Fabrikası</b> &gt; <Yazi>Permissions</Yazi> bölümünde araçları <Yazi>Always allow</Yazi> yap. Yayın yine
              senin onayına bağlı kalır.
            </p>
          </Acilir>
          <Acilir baslik="Claude kendi hazırladığı videoyu yükleyemiyorsa">
            <p>
              Claude dosyaları kapalı bir alanda hazırlar. Claude&apos;da <Yazi>Settings</Yazi> &gt; <Yazi>Capabilities</Yazi> altında <Yazi>Use the internet while making files</Yazi> ayarını aç,{" "}
              <Yazi>Allowed websites</Yazi> listesine <b>vercel.com</b> ekle. Bu liste ücretsiz planda yok; o durumda videoyu indirip panele kendin yükle, gerisini Claude yapar.
            </p>
            <p>
              Claude Code&apos;un bulut oturumunda ayarın yeri başka: ortamın ayarlarında <Yazi>Network access</Yazi> altındaki <Yazi>Allowed domains</Yazi> listesine <b>vercel.com</b> ekle.
            </p>
          </Acilir>
          <Acilir baslik="Claude yeni bir aracı görmüyorsa">
            <p>
              Paneli güncelledikten sonra bağlantının yanındaki üç noktadan <Yazi>Refresh tools list</Yazi> de.
            </p>
          </Acilir>
          <Acilir baslik="Claude Code'da kullanmak">
            <p>Bilgisayarında şu komutu çalıştır, sonra Claude Code içinde /mcp yazıp bağlan:</p>
            <KopyaSatiri ad="Terminal" deger={`claude mcp add --scope user --transport http video-fabrikasi ${mcp}`} />
          </Acilir>
          <Acilir baslik="Anahtarla bağlamak">
            <p>Tarayıcı açamayan bir ortamdan, örneğin zamanlanmış bir görevden bağlanmak için. Anahtarı bilen herkes paneli Claude gibi kullanabilir; kimseyle paylaşma.</p>
            <AnahtarFormu adres={mcp} />
          </Acilir>
        </div>
      </Bolum>
    </div>
  );
}

function Baglanti({ b, dilim, simdi }: { b: ClaudeBaglantisi; dilim: string; simdi: Date }) {
  const anahtar = b.tur === "anahtar";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
      <span className={`grid size-11 shrink-0 place-items-center rounded-alan bg-yuzey-2 ring-1 ring-cizgi ring-inset ${anahtar ? "text-ikincil" : "text-[#d97757]"}`}>
        {anahtar ? <KeyRound aria-hidden className="size-5" /> : <ClaudeIkonu boyut={24} />}
      </span>
      <div className="min-w-0 flex-1 basis-[200px]">
        <p className="truncate font-bold">{b.istemciAdi}</p>
        <p className="text-kucuk text-ikincil">
          {anahtar ? "Anahtar. " : ""}
          {b.sonKullanim ? `Son kullanım: ${cumledeZaman(b.sonKullanim, dilim, simdi)}` : `${buyukBasla(cumledeZaman(b.olusturuldu, dilim, simdi))} eklendi, henüz kullanılmadı`}
        </p>
      </div>
      <EylemPenceresi
        dugme="Bağlantıyı kes"
        dugmeKucuk
        baslik={`${b.istemciAdi} bağlantısı kesilsin mi?`}
        eylem={baglantiyiKapat}
        gizli={{ id: b.id }}
        onayYazisi="Evet, kes"
        onayTuru="tehlike"
        vazgecYazisi="Hayır, kalsın"
      >
        Claude panele artık giremez. Hazırladığı paylaşımlar yerinde durur, planlanmış yayınlar saatinde çıkar.
      </EylemPenceresi>
    </li>
  );
}

function Ornek({ metin }: { metin: string }) {
  return (
    <div className="kart flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 pr-3.5 pl-5">
      <p className="min-w-0 flex-1 basis-[260px]">&ldquo;{metin}&rdquo;</p>
      <Kopyala metin={metin} />
    </div>
  );
}

function Yetki({ baslik, maddeler, olumlu = false }: { baslik: string; maddeler: readonly string[]; olumlu?: boolean }) {
  return (
    <div>
      <h3 className="text-orta">{baslik}</h3>
      <ul className="mt-2.5 space-y-2.5">
        {maddeler.map((m) => (
          <li key={m} className="flex items-start gap-3">
            {olumlu ? <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-yesil" strokeWidth={3} /> : <X aria-hidden className="mt-0.5 size-5 shrink-0 text-ikincil" strokeWidth={3} />}
            {m}
          </li>
        ))}
      </ul>
    </div>
  );
}
