import type { Metadata } from "next";
import { DisAdres, Eposta, sahipBilgisi, YasalSayfa } from "@/bilesenler/yasal";

export const metadata: Metadata = { title: "Veri silme", robots: { index: true, follow: true } };

export default async function VeriSilme() {
  const { eposta } = await sahipBilgisi();
  return (
    <YasalSayfa baslik="Verileri silmek">
      <p>Bu paneldeki bütün bilgiler sahibinin kendi hesaplarına aittir ve istenildiği an silinebilir.</p>
      <h2>Bir hesabı kaldırmak</h2>
      <ul>
        <li>Panelde Hesaplar sayfasında hesabı aç, &quot;Hesabı panelden kaldır&quot; de. İzin anahtarı o anda silinir.</li>
        <li>
          İzni platformun kendi sayfasından da geri alabilirsin: <DisAdres href="https://myaccount.google.com/connections">Google</DisAdres>,{" "}
          <DisAdres href="https://www.facebook.com/settings?tab=business_tools">Facebook ve Instagram</DisAdres>, TikTok uygulamasında Ayarlar &gt; Güvenlik ve izinler.
        </li>
      </ul>
      <h2>Videoları silmek</h2>
      <p>Panelde videonun sayfasını aç, &quot;Videoyu sil&quot; de. Dosya ve kapağı depodan kalıcı olarak silinir.</p>
      <h2>Her şeyin silinmesini istemek</h2>
      <p>
        Bağlı bir hesapla ilgili bütün kayıtların silinmesini{" "}
        {eposta ? (
          <>
            <Eposta eposta={eposta} /> adresine yazarak
          </>
        ) : (
          "panelin sahibinden"
        )}{" "}
        isteyebilirsin. İstek en geç 30 gün içinde yerine getirilir.
      </p>
      <section lang="en">
        <h2>In English</h2>
        <p className="mt-4">
          To delete data, remove the account from the panel&apos;s accounts page; its access token is deleted immediately. You can also revoke access from your Google, Facebook or TikTok settings. To
          have every record about a connected account deleted,{" "}
          {eposta ? (
            <>
              write to <Eposta eposta={eposta} />
            </>
          ) : (
            "contact the owner of this panel"
          )}
          . Requests are completed within 30 days.
        </p>
      </section>
    </YasalSayfa>
  );
}
