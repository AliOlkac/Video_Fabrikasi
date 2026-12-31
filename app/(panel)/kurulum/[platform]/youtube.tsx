import { Acilir, Adim, AdimListesi, DisBag, KopyaListesi, KopyaSatiri, Yazi } from "@/bilesenler/adimlar";
import { EkleBagi } from "@/bilesenler/ekle-bagi";
import { dugmeSinifi } from "@/bilesenler/dugme";
import Link from "next/link";
import { anaAlanAdi } from "@/lib/alan-adi";
import type { UygulamaDurumu } from "@/lib/uygulamalar";
import { UygulamaFormu } from "./uygulama-formu";

const KONSOL = "https://console.cloud.google.com";

export function YoutubeKurulumu({ adres, durum }: { adres: string; durum: UygulamaDurumu }) {
  return (
    <AdimListesi>
      <Adim no={1} baslik="Google Cloud'da proje aç">
        <p>
          Proje adına <b>Video Fabrikası</b> yaz ve <Yazi>Create</Yazi> düğmesine bas. Ücretsizdir.
        </p>
        <DisBag href={`${KONSOL}/projectcreate`}>Proje açma sayfası</DisBag>
      </Adim>

      <Adim no={2} baslik="YouTube bağlantısını aç">
        <p>
          Sayfanın üstünde az önce açtığın projenin seçili olduğuna bak, sonra <Yazi>Enable</Yazi> düğmesine bas.
        </p>
        <DisBag href={`${KONSOL}/apis/library/youtube.googleapis.com`}>YouTube Data API sayfası</DisBag>
      </Adim>

      <Adim no={3} baslik="Uygulamanı tanıt">
        <p>
          <Yazi>Get started</Yazi> düğmesine bas. Ad olarak <b>Video Fabrikası</b> yaz, e-posta adresini seç, <Yazi>External</Yazi> seçeneğini işaretle ve bitir.
        </p>
        <p>
          Sonra <Yazi>Branding</Yazi> sayfasında şu adresleri aynı adlı alanlara yapıştır ve <Yazi>Save</Yazi> de:
        </p>
        <KopyaListesi>
          <KopyaSatiri ad="Authorized domain (önce bunu ekle)" deger={anaAlanAdi(adres)} />
          <KopyaSatiri ad="Application home page" deger={`${adres}/giris`} />
          <KopyaSatiri ad="Application privacy policy link" deger={`${adres}/gizlilik`} />
          <KopyaSatiri ad="Application terms of service link" deger={`${adres}/kosullar`} />
        </KopyaListesi>
        <DisBag href={`${KONSOL}/auth/branding`}>Branding sayfası</DisBag>
      </Adim>

      <Adim no={4} baslik="Gereken izni ekle">
        <p>
          <Yazi>Add or remove scopes</Yazi> düğmesine bas. Açılan panelin en altındaki <Yazi>Manually add scopes</Yazi> kutusuna aşağıdakini yapıştır, <Yazi>Add to table</Yazi> ve <Yazi>Update</Yazi>{" "}
          de. Sayfanın altındaki <Yazi>Save</Yazi> ile bitir.
        </p>
        <KopyaSatiri ad="Scope" deger="https://www.googleapis.com/auth/youtube" />
        <DisBag href={`${KONSOL}/auth/scopes`}>Data Access sayfası</DisBag>
      </Adim>

      <Adim no={5} id="yayina-al" baslik="Uygulamayı yayına al">
        <p>
          <Yazi>Publish app</Yazi> düğmesine bas ve onayla. Durum <Yazi>In production</Yazi> olmalı. Bu adım atlanırsa YouTube izni <b>her 7 günde bir düşer</b>.
        </p>
        <p>Google doğrulama (verification) önerirse yapmana gerek yok; yalnızca kendi kanalların için kullanıyorsun.</p>
        <DisBag href={`${KONSOL}/auth/audience`}>Audience sayfası</DisBag>
        <Acilir baslik="Publish app düğmesi soluk görünüyor">
          <p>3. adımdaki adreslerden biri eksiktir. Dördünü de yapıştırıp kaydettikten sonra bu sayfayı yenile.</p>
        </Acilir>
      </Adim>

      <Adim no={6} id="bilgiler" baslik="Anahtarı al, buraya yapıştır" tamam={durum.kurulu}>
        <p>
          <Yazi>Application type</Yazi> için <Yazi>Web application</Yazi> seç. <Yazi>Authorized redirect URIs</Yazi> altında <Yazi>Add URI</Yazi> deyip şunu yapıştır, sonra <Yazi>Create</Yazi>{" "}
          düğmesine bas:
        </p>
        <KopyaSatiri ad="Authorized redirect URI" deger={`${adres}/baglan/youtube/donus`} />
        <DisBag href={`${KONSOL}/auth/clients/create`}>Client açma sayfası</DisBag>
        <p>
          Açılan pencerede iki değer görünür. <b>Pencereyi kapatmadan</b> ikisini de buraya yapıştır; Google gizli anahtarı bir daha göstermez.
        </p>
        <UygulamaFormu durum={durum} kimlikAdi="Client ID" sirAdi="Client secret" ornek="123456-abc.apps.googleusercontent.com" />
      </Adim>

      <Adim no={7} baslik="Kanalını bağla">
        {durum.kurulu ? (
          <>
            <p>
              Google &quot;Google hasn&apos;t verified this app&quot; diye uyarır. Uygulama senin olduğu için sorun değil: <Yazi>Advanced</Yazi> de, alttaki <Yazi>Go to … (unsafe)</Yazi> bağlantısına
              bas ve izin ver. Birden fazla kanalın varsa Google hangisi olduğunu sorar.
            </p>
            <EkleBagi yol={{ href: "/baglan/youtube", disari: true }} className={dugmeSinifi()}>
              YouTube kanalı bağla
            </EkleBagi>
          </>
        ) : (
          <p className="text-ikincil">6. adımdaki bilgileri kaydedince düğme burada görünür.</p>
        )}
        <Acilir baslik={'Google "Bu uygulama engellendi" diyor'}>
          <p>Google bazı hesaplarda doğrulanmamış uygulamaları tamamen kapatıyor ve nedenini söylemiyor. Sırayla şunları dene:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Google hesabında <b>Gelişmiş Koruma</b> açıksa ya da hesap bir iş/okul hesabıysa kapatmak gerekir. Kanalı yöneten başka bir Google hesabıyla da bağlayabilirsin.
            </li>
            <li>
              5. adımdaki sayfada <Yazi>Back to testing</Yazi> de, <Yazi>Test users</Yazi> altına kanalın e-postasını ekle ve yeniden bağla. Bu durumda izin 7 günde bir düşer, panel sana hatırlatır.
            </li>
            <li>
              Olmazsa kanalı{" "}
              <Link href="/hesaplar/elle?platform=youtube" className="bag">
                kullanıcı adıyla ekle
              </Link>
              ; video ve metin yine hazır gelir, yüklemeyi sen yaparsın.
            </li>
          </ol>
        </Acilir>
      </Adim>
    </AdimListesi>
  );
}
