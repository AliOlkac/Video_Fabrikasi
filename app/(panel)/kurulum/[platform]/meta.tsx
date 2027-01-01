import { Download } from "lucide-react";
import { Acilir, Adim, AdimListesi, DisBag, KopyaListesi, KopyaSatiri, Yazi } from "@/bilesenler/adimlar";
import { dugmeSinifi, DugmeBag } from "@/bilesenler/dugme";
import { IletisimUyarisi } from "@/bilesenler/iletisim-uyarisi";
import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Etiket, Uyari } from "@/bilesenler/parcalar";
import { META_IZINLERI } from "@/lib/platformlar/meta";
import type { UygulamaDurumu } from "@/lib/uygulamalar";
import { jetonuKaydet } from "../eylemler";
import { UygulamaFormu } from "./uygulama-formu";

const AYARLAR = "https://business.facebook.com/settings";

export function MetaKurulumu({ adres, durum, bitis }: { adres: string; durum: UygulamaDurumu; bitis: string | null }) {
  return (
    <>
      <div className="mb-4">
        <Uyari baslik="Başlamadan bil">
          <ul className="list-disc space-y-1 pl-5">
            <li>Kişisel Facebook profiline ve kişisel Instagram hesabına dışarıdan yayın yapılamaz. Facebook&apos;ta sayfa, Instagram&apos;da profesyonel hesap gerekir.</li>
            <li>Meta bu ekranları sık değiştiriyor. Bir düğmenin adı tutmuyorsa en yakın anlamlısını seç.</li>
          </ul>
        </Uyari>
      </div>
      <AdimListesi>
        <Adim no={1} baslik="Instagram hesaplarını profesyonel yap">
          <p>
            Telefonda Instagram &gt; Ayarlar &gt; <b>Hesap türü ve araçları</b> &gt; <b>Profesyonel hesaba geç</b>. Ücretsizdir. Hesabın zaten profesyonelse geç.
          </p>
        </Adim>

        <Adim no={2} baslik="Hesaplarını işletme portföyünde topla">
          <p>
            Portföyün yoksa Meta açman için yönlendirir. <Yazi>Accounts</Yazi> altında <Yazi>Pages</Yazi> bölümüne Facebook sayfalarını, <Yazi>Instagram accounts</Yazi> bölümüne Instagram hesaplarını
            ekle. Bir Instagram hesabı aynı anda yalnızca bir portföyde olabilir.
          </p>
          <DisBag href={AYARLAR}>Business ayarları</DisBag>
        </Adim>

        <Adim no={3} baslik="Meta uygulaması oluştur">
          <p>
            Meta ilk girişte geliştirici kaydı ister; telefonunu ya da e-postanı doğrulayıp devam et. Sonra <Yazi>Create app</Yazi> düğmesine bas, ad olarak <b>Video Fabrikam</b> gibi bir şey yaz.{" "}
            <Yazi>Use cases</Yazi> adımında <Yazi>Content management</Yazi> süzgecini açıp <b>ikisini birden</b> işaretle:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <Yazi>Manage everything on your Page</Yazi>
            </li>
            <li>
              <Yazi>Manage messaging & content on Instagram</Yazi>
            </li>
          </ul>
          <p>
            <Yazi>Business</Yazi> adımında 2. adımdaki portföyü seç. Bu seçimler sonradan değişmiyor; yanlış olursa yeni uygulama açmak gerekir.
          </p>
          <DisBag href="https://developers.facebook.com/apps/">Uygulamalar sayfası</DisBag>
        </Adim>

        <Adim no={4} baslik="İzinleri ekle">
          <p>
            Uygulamanın <Yazi>Use cases</Yazi> sayfasında her iki kullanımın yanındaki <Yazi>Customize</Yazi> düğmesine bas ve şu izinlerin yanındaki <Yazi>Add</Yazi> düğmelerine dokun:
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <IzinKutusu baslik="Facebook sayfaları" izinler={[...META_IZINLERI.ortak, ...META_IZINLERI.facebook]} ek={["read_insights", "pages_manage_engagement"]} />
            <IzinKutusu baslik="Instagram" izinler={META_IZINLERI.instagram} ek={["instagram_manage_insights"]} />
          </div>
        </Adim>

        <Adim no={5} id="bilgiler" baslik="Uygulama bilgilerini doldur, anahtarı buraya yapıştır" tamam={durum.kurulu}>
          <p>
            Soldan <Yazi>App settings</Yazi> &gt; <Yazi>Basic</Yazi> sayfasını aç. Simgeyi yükle, bir kategori seç ve şu adresleri yapıştırıp kaydet:
          </p>
          <IletisimUyarisi />
          <KopyaListesi>
            <KopyaSatiri ad="Privacy policy URL" deger={`${adres}/gizlilik`} />
            <KopyaSatiri ad="Terms of Service URL" deger={`${adres}/kosullar`} />
            <KopyaSatiri ad="User data deletion (Data deletion instructions URL)" deger={`${adres}/veri-silme`} />
          </KopyaListesi>
          <a href="/ikon-1024.png" download="video-fabrikasi-simge.png" className={dugmeSinifi("cerceve", true)}>
            <Download aria-hidden className="size-[18px]" />
            App icon için simgeyi indir
          </a>
          <p>
            Aynı sayfanın üstündeki iki değeri buraya yapıştır. <Yazi>App secret</Yazi> için önce <Yazi>Show</Yazi> demen gerekir.
          </p>
          <UygulamaFormu durum={durum} kimlikAdi="App ID" sirAdi="App secret" ornek="1234567890123456" />
        </Adim>

        <Adim no={6} id="yayina-al" baslik="Uygulamayı yayına al">
          <p>
            Sol menüde <Yazi>Publish</Yazi> sayfasını aç ve <Yazi>Publish</Yazi> düğmesine bas. App Review istemez; hesaplar senin.
          </p>
          <Uyari ton="uyari" baslik="Bu adımı atlama">
            Uygulama yayında değilse paylaşımların <b>sana görünür ama başka kimse göremez</b>. İlk paylaşımdan sonra bağlantıyı gizli pencerede açıp kontrol et.
          </Uyari>
        </Adim>

        <Adim no={7} id="sistem" baslik="Sistem kullanıcısı aç, hesapları ona ver">
          <p>
            Business ayarlarında <Yazi>Users</Yazi> &gt; <Yazi>System users</Yazi> &gt; <Yazi>Add</Yazi>. Ad olarak <b>Panel</b> yaz, rol <Yazi>Employee</Yazi> yeterli. Sonra{" "}
            <Yazi>Assign assets</Yazi> de ve sırayla ver:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <Yazi>Apps</Yazi>: 3. adımdaki uygulama, <Yazi>Manage app</Yazi>
            </li>
            <li>
              <Yazi>Pages</Yazi>: her Facebook sayfası, tam yetkiyle
            </li>
            <li>
              <Yazi>Instagram accounts</Yazi>: her Instagram hesabı, tam yetkiyle
            </li>
          </ul>
          <p>
            <b>Sonradan yeni hesap eklemek için</b> hesabı 2. adımdaki gibi portföye al, burada sistem kullanıcısına ver ve panelde Hesaplar sayfasından seç. Gerisini yeniden yapman gerekmez.
          </p>
          <DisBag href={`${AYARLAR}/system-users`}>Sistem kullanıcıları</DisBag>
          <Acilir baslik="Bir adım kilitli ya da bekleme süresi istiyor">
            <p>
              Meta yeni portföylerde ve yeni eklenen yöneticilerde bazı işlemleri birkaç gün bekletebiliyor. Bu sırada hesaplarını kullanıcı adıyla ekleyip çalışmaya başlayabilirsin; sonra otomatiğe
              geçer.
            </p>
          </Acilir>
        </Adim>

        <Adim no={8} id="jeton" baslik="Jeton üret, buraya yapıştır" tamam={durum.jetonVar}>
          <p>
            Aynı sayfada <Yazi>Generate token</Yazi> düğmesine bas, uygulamanı seç, süre olarak varsa <Yazi>Never</Yazi> seç. 4. adımdaki izinlerin hepsini işaretle, üret ve kopyala.
          </p>
          {durum.kurulu ? (
            <EylemFormu eylem={jetonuKaydet} className="space-y-4 rounded-[14px] border-2 border-metin p-4 sm:p-5">
              <div>
                <Etiket
                  id="jeton-alani"
                  yardim={
                    durum.jetonVar ? `Kayıtlı bir jeton var${bitis ? `, ${bitis} gününe kadar geçerli` : ""}. Yenisini yapıştırırsan onun yerine geçer.` : "EAA ile başlar. Şifrelenerek saklanır."
                  }
                >
                  Jeton
                </Etiket>
                <textarea
                  id="jeton-alani"
                  name="jeton"
                  required
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="EAA…"
                  aria-describedby="jeton-alani-yardim"
                  className="alan min-h-[96px] font-mono text-kucuk break-all"
                />
              </div>
              <GonderDugmesi bekleyen="Meta'ya soruluyor">Jetonu kaydet, hesapları bul</GonderDugmesi>
            </EylemFormu>
          ) : (
            <p className="text-ikincil">Önce 5. adımdaki App ID ve App secret bilgilerini kaydet; jeton alanı burada açılır.</p>
          )}
          {durum.jetonVar && (
            <DugmeBag href="/hesaplar/sec" tur="cerceve">
              Kayıtlı jetonla hesapları göster
            </DugmeBag>
          )}
          <Acilir baslik="Never seçeneği yok">
            <p>Meta bazı işletmelerde yalnızca 60 günlük jetona izin veriyor. Onu seç; panel süresi dolmadan kendiliğinden yeniler.</p>
          </Acilir>
        </Adim>
      </AdimListesi>
    </>
  );
}

function IzinKutusu({ baslik, izinler, ek }: { baslik: string; izinler: readonly string[]; ek: string[] }) {
  return (
    <div className="rounded-alan border border-cizgi bg-yuzey-2 p-4">
      <h3 className="font-bold tracking-normal">{baslik}</h3>
      <ul className="mt-2 space-y-1 font-mono text-kucuk">
        {izinler.map((i) => (
          <li key={i} className="break-all">
            {i}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-kucuk text-ikincil">İzlenme sayıları için ayrıca:</p>
      <ul className="mt-1 space-y-1 font-mono text-kucuk">
        {ek.map((i) => (
          <li key={i} className="break-all">
            {i}
          </li>
        ))}
      </ul>
    </div>
  );
}
