import type { Metadata } from "next";
import Link from "next/link";
import { DisAdres, Eposta, sahipBilgisi, YasalSayfa } from "@/bilesenler/yasal";

export const metadata: Metadata = { title: "Gizlilik", robots: { index: true, follow: true } };

export default async function Gizlilik() {
  const { ad, eposta } = await sahipBilgisi();
  return (
    <YasalSayfa baslik="Gizlilik">
      <p>
        Video Fabrikası, {ad ? <b>{ad}</b> : "sahibi"} tarafından yalnızca kendi sosyal medya hesaplarında video yayınlamak için kullanılan özel bir araçtır. Başkalarına üyelik açmaz, ziyaretçiden
        bilgi toplamaz, reklam ya da izleme kodu kullanmaz.
      </p>

      <h2>Hangi bilgiler saklanır?</h2>
      <ul>
        <li>Sahibinin bağladığı YouTube, TikTok, Instagram ve Facebook hesaplarının adı, kullanıcı adı, profil resmi ve hesap numarası</li>
        <li>Bu hesaplarda yayın yapmak için platformların verdiği izin anahtarları (şifrelenmiş olarak)</li>
        <li>Yüklenen videolar, kapaklar, başlıklar, açıklamalar ve etiketler</li>
        <li>Yayınlanan videoların izlenme, beğeni ve yorum sayıları</li>
      </ul>

      <h2>Ne için kullanılır?</h2>
      <p>
        Yalnızca sahibinin onayladığı videoları kendi hesaplarında yayınlamak ve sonuçlarını göstermek için. Bilgiler satılmaz, reklam için kullanılmaz, yapay zekâ modeli eğitmek için kullanılmaz.
      </p>

      <h2>Kimlerle paylaşılır?</h2>
      <ul>
        <li>Videolar ve metinler, sahibinin seçtiği platforma (YouTube, TikTok, Instagram, Facebook) gönderilir.</li>
        <li>Veriler Vercel ve bağlı veritabanı hizmetinde barındırılır.</li>
        <li>Sahibi, Claude adlı yapay zekâ yardımcısına izin verdiyse Claude video bilgilerini, metinleri, takvimi ve izlenme sayılarını görebilir. Şifreleri ve izin anahtarlarını göremez.</li>
      </ul>

      <h2>YouTube</h2>
      <p>
        Bu araç YouTube API Services kullanır. YouTube hesabını bağlayan kişi <DisAdres href="https://www.youtube.com/t/terms">YouTube Hizmet Şartları</DisAdres> ile{" "}
        <DisAdres href="https://policies.google.com/privacy">Google Gizlilik Politikası</DisAdres> kapsamındadır. Verilen izin{" "}
        <DisAdres href="https://myaccount.google.com/connections">Google hesabı bağlantıları</DisAdres> sayfasından istenildiği an geri alınabilir. Google&apos;dan alınan verilerin kullanımı, sınırlı
        kullanım şartları dahil <DisAdres href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</DisAdres> kurallarına uyar.
      </p>

      <h2>Ne kadar saklanır, nasıl silinir?</h2>
      <p>
        Hesap panelden kaldırılınca izin anahtarı hemen silinir. Yayınlanmış videoların dosyaları kısa süre sonra kendiliğinden silinir. Ayrıntılar{" "}
        <Link href="/veri-silme" className="bag">
          veri silme
        </Link>{" "}
        sayfasındadır.
      </p>

      <h2>İletişim</h2>
      <p>
        Sorular için: <Eposta eposta={eposta} />
      </p>

      <section lang="en">
        <h2>In English</h2>
        <p className="mt-4">
          This is a private tool used by its owner to publish videos to the owner&apos;s own YouTube, TikTok, Instagram and Facebook accounts. It stores the connected accounts&apos; names, encrypted
          access tokens, uploaded videos, captions and view counts, only to publish and report on that content. Data is never sold, used for advertising or used to train AI models. It uses YouTube API
          Services; its use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Access can be revoked at any time from
          the Google account connections page.
        </p>
      </section>
    </YasalSayfa>
  );
}
