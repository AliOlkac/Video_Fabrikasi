import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DepoGostergesi } from "@/bilesenler/depo-gostergesi";
import { DugmeBag } from "@/bilesenler/dugme";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Bolum, Etiket, Hap, SayfaBasligi } from "@/bilesenler/parcalar";
import { EylemPenceresi } from "@/bilesenler/pencere";
import { panelAdresi } from "@/lib/adres";
import { ayarOku } from "@/lib/ayarlar";
import { hesaplariGetir } from "@/lib/hesaplar";
import { markalariGetir } from "@/lib/markalar";
import { depoKullanimi } from "@/lib/videolar";
import { yoneticiGerekli } from "@/lib/yonetici";
import { CikisDugmesi } from "./cikis";
import { depoyuKaydet, markayiEkle, paneliKaydet, sahibiKaydet, simdiTemizle } from "./eylemler";
import { DEPO_BOYUTLARI, SAAT_DILIMLERI, TEMIZLIK_GUNLERI } from "./secenekler";

export const metadata: Metadata = { title: "Ayarlar" };

export default async function Ayarlar() {
  await yoneticiGerekli();
  const [markalar, hesaplar, depo, depoSiniri, adres, dilim, temizlik, sahipAdi, sahipEposta] = await Promise.all([
    markalariGetir(),
    hesaplariGetir(),
    depoKullanimi(),
    ayarOku("depoSiniriGb"),
    panelAdresi(),
    ayarOku("saatDilimi"),
    ayarOku("temizlikGunu"),
    ayarOku("sahipAdi"),
    ayarOku("sahipEposta"),
  ]);
  const gun = temizlik === null ? "hic" : String(temizlik);
  const sinir = String(depoSiniri);

  return (
    <div className="max-w-[860px]">
      <SayfaBasligi baslik="Ayarlar" />

      <div id="markalar">
        <Bolum className="" baslik="Markalar" alt="Birlikte yönettiğin hesapların adı. Claude metinleri markanın diline göre yazar, onay kuralı da markadan gelir.">
          {markalar.length > 0 && (
            <ul className="kart satirlar mb-3 overflow-hidden">
              {markalar.map((m) => {
                const adet = hesaplar.filter((h) => h.markaId === m.id).length;
                return (
                  <li key={m.id}>
                    <Link href={`/ayarlar/markalar/${m.id}`} className="flex min-h-[72px] items-center gap-4 px-5 py-3 transition-colors hover:bg-yuzey-2">
                      <span aria-hidden className="size-4 shrink-0 rounded-full" style={{ background: m.renk }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{m.ad}</span>
                        <span className="block text-kucuk text-ikincil">{adet ? `${adet} hesap` : "Hesabı yok"}</span>
                      </span>
                      {!m.onayGerekli && <Hap ton="mavi">Onaysız yayınlanır</Hap>}
                      <ChevronRight aria-hidden className="size-5 shrink-0 text-ikincil" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <EylemFormu eylem={markayiEkle} className="kart p-5">
            <Etiket id="yeni-marka">Yeni marka</Etiket>
            <div className="flex flex-wrap gap-2.5">
              <input id="yeni-marka" name="ad" required maxLength={60} placeholder="Kanalının adı" className="alan flex-1 basis-[220px]" />
              <GonderDugmesi tur="cerceve" bekleyen="Ekleniyor">
                Ekle
              </GonderDugmesi>
            </div>
          </EylemFormu>
        </Bolum>
      </div>

      <div id="depo">
        <Bolum baslik="Video deposu">
          <div className="kart p-5 sm:p-6">
            <DepoGostergesi depo={depo} />
            <EylemFormu key={`${gun}:${sinir}`} eylem={depoyuKaydet} className="mt-6 space-y-5 border-t border-cizgi pt-5">
              <div>
                <Etiket id="gun" yardim="Yalnızca her hesapta yayınlanmış videoların dosyası silinir. Paylaşım geçmişi ve platformlardaki videolar durur.">
                  Yayınlanan videoların dosyası
                </Etiket>
                <select id="gun" name="gun" defaultValue={gun in TEMIZLIK_GUNLERI ? gun : "7"} aria-describedby="gun-yardim" className="alan">
                  {Object.entries(TEMIZLIK_GUNLERI)
                    .sort(([a], [b]) => (Number(a) || 999) - (Number(b) || 999))
                    .map(([k, ad]) => (
                      <option key={k} value={k}>
                        {k === "hic" ? ad : `${ad} silinsin`}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <Etiket id="sinir" yardim="Vercel'de ücretli plana geçince artır. Ücretsiz planda 1 GB aşılırsa Vercel depoyu 30 gün kapatır; panel bunu önlemek için sınırı aşan videoyu almaz.">
                  Deponun büyüklüğü
                </Etiket>
                <select id="sinir" name="sinir" defaultValue={sinir in DEPO_BOYUTLARI ? sinir : "1"} aria-describedby="sinir-yardim" className="alan">
                  {Object.entries(DEPO_BOYUTLARI).map(([k, ad]) => (
                    <option key={k} value={k}>
                      {ad}
                    </option>
                  ))}
                </select>
              </div>
              <GonderDugmesi tur="cerceve" bekleyen="Kaydediliyor">
                Kaydet
              </GonderDugmesi>
            </EylemFormu>
            <div className="mt-4">
              <EylemPenceresi
                dugme="Yayınlananları şimdi temizle"
                dugmeTuru="yumusak"
                dugmeKucuk
                baslik="Yayınlanmış videoların dosyaları silinsin mi?"
                eylem={simdiTemizle}
                onayYazisi="Evet, sil"
                onayTuru="tehlike"
              >
                Her hesapta yayınlanmış, bekleyen işi kalmamış videoların dosyası depodan silinir. Aynı videoyu yeniden paylaşmak istersen baştan yüklemen gerekir.
              </EylemPenceresi>
            </div>
          </div>
        </Bolum>
      </div>

      <div id="panel">
        <Bolum baslik="Panel">
          <EylemFormu key={`${adres}:${dilim}`} eylem={paneliKaydet} className="kart space-y-5 p-5 sm:p-6">
            <div>
              <Etiket id="adres" yardim="Kendi alan adını bağladıysan buraya yaz. Değiştirirsen Google, TikTok ve Meta'ya verdiğin adresleri ve Claude bağlantısını da yenilemen gerekir.">
                Panelin adresi
              </Etiket>
              <input
                id="adres"
                name="adres"
                required
                defaultValue={adres}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="adres-yardim"
                className="alan font-mono text-kucuk"
              />
            </div>
            <div>
              <Etiket id="dilim">Saat dilimi</Etiket>
              <select id="dilim" name="dilim" defaultValue={dilim} className="alan">
                {SAAT_DILIMLERI.map((d) => (
                  <option key={d} value={d}>
                    {d.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <GonderDugmesi bekleyen="Kaydediliyor">Kaydet</GonderDugmesi>
          </EylemFormu>
          <div className="kart mt-3 flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6">
            <p className="max-w-[46ch]">YouTube, Instagram ve Facebook kurulumları ile panelin eksik parçaları.</p>
            <DugmeBag href="/kurulum" tur="cerceve">
              Kurulumu aç
            </DugmeBag>
          </div>
        </Bolum>
      </div>

      <Bolum
        baslik="Gizlilik sayfasındaki bilgilerin"
        alt={
          <>
            Google, TikTok ve Meta uygulama kaydında bir gizlilik sayfası ister. Buraya yazdıkların herkese açık{" "}
            <Link href="/gizlilik" className="bag">
              gizlilik sayfasında
            </Link>{" "}
            görünür.
          </>
        }
      >
        <EylemFormu key={`${sahipAdi}:${sahipEposta}`} eylem={sahibiKaydet} className="kart space-y-5 p-5 sm:p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <Etiket id="sahip-ad">Ad ya da işletme adı</Etiket>
              <input id="sahip-ad" name="ad" maxLength={100} defaultValue={sahipAdi} autoComplete="organization" className="alan" />
            </div>
            <div>
              <Etiket id="sahip-eposta">İletişim e-postası</Etiket>
              <input id="sahip-eposta" name="eposta" type="email" maxLength={200} defaultValue={sahipEposta} autoComplete="email" className="alan" />
            </div>
          </div>
          <GonderDugmesi bekleyen="Kaydediliyor">Kaydet</GonderDugmesi>
        </EylemFormu>
      </Bolum>

      <Bolum baslik="Oturum">
        <div className="kart flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6">
          <p className="max-w-[52ch] text-ikincil">Bütün cihazlardaki oturumları birden kapatmak için Vercel&apos;de PANEL_SIFRESI değerini değiştirip paneli yeniden yayınla.</p>
          <CikisDugmesi />
        </div>
      </Bolum>
    </div>
  );
}
