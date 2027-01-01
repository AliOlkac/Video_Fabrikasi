import { Download } from "lucide-react";
import { Acilir, Adim, AdimListesi, DisBag, KopyaListesi, KopyaSatiri, Yazi } from "@/bilesenler/adimlar";
import { EkleBagi } from "@/bilesenler/ekle-bagi";
import { dugmeSinifi, DugmeBag } from "@/bilesenler/dugme";
import { IletisimUyarisi } from "@/bilesenler/iletisim-uyarisi";
import { SecimKutusu } from "@/bilesenler/secim";
import { tiktokKapsamlari } from "@/lib/platformlar/tiktok";
import type { UygulamaDurumu } from "@/lib/uygulamalar";
import { UygulamaFormu } from "./uygulama-formu";

export function TiktokKurulumu({ adres, durum }: { adres: string; durum: UygulamaDurumu }) {
  const s = durum.secenekler;
  const kapsamlar = tiktokKapsamlari({ istemciKimligi: "", istemciSirri: "", secenekler: s });
  return (
    <>
      <section className="kart mb-4 p-5 sm:p-7">
        <h2 className="text-bolum">Bu kurulum isteğe bağlı</h2>
        <p className="mt-2 max-w-[70ch]">
          TikTok, kişisel panellerin herkese açık video paylaşmasına izin vermiyor. En sorunsuz yol hesabı <b>kullanıcı adıyla</b> eklemek: video ve metin hazır gelir, son dokunuşu sen yaparsın.
        </p>
        <p className="mt-2 max-w-[70ch] text-ikincil">
          Aşağıdaki kurulumla video, telefonundaki TikTok gelen kutuna taslak olarak düşer; indirmen gerekmez. Metni yine sen yapıştırırsın. Bazı hesaplarda taslağın görünmediği bildiriliyor, bu
          yüzden önce tek videoyla dene.
        </p>
        <DugmeBag href="/hesaplar/elle?platform=tiktok" className="mt-5">
          Kullanıcı adıyla ekle
        </DugmeBag>
      </section>

      <AdimListesi>
        <Adim no={1} baslik="TikTok'ta uygulama aç">
          <p>
            Geliştirici hesabına gir, <Yazi>Manage apps</Yazi> &gt; <Yazi>Connect an app</Yazi>. Sahip olarak kendini seç. Uygulama adında &quot;TikTok&quot; geçmesin; <b>Video Fabrikası</b> uygundur.
          </p>
          <DisBag href="https://developers.tiktok.com/apps/">TikTok uygulamalarım</DisBag>
        </Adim>

        <Adim no={2} baslik="Deneme ortamı (Sandbox) aç">
          <p>
            Sayfanın üstündeki anahtarı <Yazi>Sandbox</Yazi> konumuna getir ve <Yazi>Create Sandbox</Yazi> de. Bundan sonraki her şey Sandbox içinde yapılır; kendi hesapların için yeterlidir.
          </p>
        </Adim>

        <Adim no={3} baslik="Bilgileri ve adresleri gir">
          <p>
            Simgeyi yükle, platform olarak <Yazi>Web</Yazi> seç (<b>Desktop değil</b>) ve şunları yapıştır:
          </p>
          <IletisimUyarisi />
          <KopyaListesi>
            <KopyaSatiri ad="Terms of Service URL" deger={`${adres}/kosullar`} />
            <KopyaSatiri ad="Privacy Policy URL" deger={`${adres}/gizlilik`} />
            <KopyaSatiri ad="Web/Desktop URL" deger={`${adres}/giris`} />
          </KopyaListesi>
          <a href="/ikon-1024.png" download="video-fabrikasi-simge.png" className={dugmeSinifi("cerceve", true)}>
            <Download aria-hidden className="size-[18px]" />
            App icon için simgeyi indir
          </a>
          <Acilir baslik="TikTok adresin sana ait olduğunu doğrulamak istiyor">
            <p>
              <Yazi>URL properties</Yazi> altında <Yazi>URL prefix</Yazi> seç, aşağıdaki adresi yapıştır. TikTok bir dosya indirmeni ister; <b>hiçbir yere yüklemen gerekmez</b>, panel o dosyayı
              kendisi sunar. Doğrudan <Yazi>Verify</Yazi> de.
            </p>
            <KopyaSatiri ad="URL prefix" deger={`${adres}/`} />
          </Acilir>
        </Adim>

        <Adim no={4} baslik="Ürünleri ve izinleri ekle">
          <p>
            <Yazi>Add products</Yazi> ile <Yazi>Login Kit</Yazi> ve <Yazi>Content Posting API</Yazi> ekle. <Yazi>Login Kit</Yazi> içindeki <Yazi>Redirect URI</Yazi> alanına şunu yapıştır:
          </p>
          <KopyaSatiri ad="Redirect URI (Web)" deger={`${adres}/baglan/tiktok/donus`} />
          <p>
            <Yazi>Scopes</Yazi> bölümünde şunlar ekli olmalı: <b className="font-mono text-kucuk">{kapsamlar.join(", ")}</b>
          </p>
        </Adim>

        <Adim no={5} baslik="Hesaplarını hedef kullanıcı yap">
          <p>
            <Yazi>Target users</Yazi> altında <Yazi>Add account</Yazi> de ve videoların gideceği her TikTok hesabıyla bir kez giriş yap. En fazla 10 hesap eklenir. Yeni hesap eklerken de önce buraya
            uğra.
          </p>
        </Adim>

        <Adim no={6} id="bilgiler" baslik="Anahtarı buraya yapıştır" tamam={durum.kurulu}>
          <p>
            Sandbox sayfasındaki <Yazi>Client key</Yazi> ve <Yazi>Client secret</Yazi> değerlerini kopyala. Üretim (Production) anahtarları farklıdır, onları kullanma.
          </p>
          <UygulamaFormu durum={durum} kimlikAdi="Client key" sirAdi="Client secret" ornek="sbaw…">
            <div className="space-y-1">
              <SecimKutusu name="istatistik" defaultChecked={s.istatistik === true} yardim="TikTok'ta video.list iznini de eklemen gerekir. Açtıktan sonra hesabı yeniden bağla.">
                İzlenme sayılarını da al
              </SecimKutusu>
              <SecimKutusu name="pkce" defaultChecked={s.pkce === true} yardim="Yalnızca TikTok izin ekranı 10007 ya da code_challenge hatası verirse aç.">
                Alternatif giriş yöntemi
              </SecimKutusu>
              <SecimKutusu
                name="dogrudan"
                defaultChecked={s.dogrudan === true}
                yardim="TikTok denetiminden geçmemiş uygulamalar yalnızca gizli hesaplara, yalnızca senin görebileceğin video koyabilir. Denetimden geçtiysen aç."
              >
                Doğrudan paylaşma
              </SecimKutusu>
            </div>
          </UygulamaFormu>
        </Adim>

        <Adim no={7} baslik="Hesabını bağla">
          {durum.kurulu ? (
            <>
              <p>
                TikTok tarayıcıda hangi hesap açıksa ona izin verir. Önce tiktok.com&apos;da <b>eklemek istediğin hesapla</b> giriş yapmış olduğuna bak.
              </p>
              <EkleBagi yol={{ href: "/baglan/tiktok", disari: true }} className={dugmeSinifi()}>
                TikTok hesabı bağla
              </EkleBagi>
            </>
          ) : (
            <p className="text-ikincil">6. adımdaki bilgileri kaydedince düğme burada görünür.</p>
          )}
        </Adim>
      </AdimListesi>
    </>
  );
}
