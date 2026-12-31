import type { Metadata } from "next";
import { DisAdres, Eposta, sahipBilgisi, YasalSayfa } from "@/bilesenler/yasal";

export const metadata: Metadata = { title: "Koşullar", robots: { index: true, follow: true } };

export default async function Kosullar() {
  const { ad, eposta } = await sahipBilgisi();
  return (
    <YasalSayfa baslik="Kullanım koşulları">
      <p>
        Video Fabrikası, {ad ? <b>{ad}</b> : "sahibi"} tarafından kendi sosyal medya hesaplarını yönetmek için kullanılan özel bir araçtır. Herkese açık bir hizmet değildir; yalnızca sahibi giriş
        yapabilir.
      </p>
      <h2>Kullanım</h2>
      <ul>
        <li>Araç yalnızca sahibinin kendi hesaplarında ve sahibinin onayıyla yayın yapar.</li>
        <li>Yayınlanan içeriğin sorumluluğu hesabın sahibine aittir.</li>
        <li>
          Yayınlar ilgili platformun kurallarına uyar: <DisAdres href="https://www.youtube.com/t/terms">YouTube</DisAdres>,{" "}
          <DisAdres href="https://www.tiktok.com/legal/terms-of-service">TikTok</DisAdres>, <DisAdres href="https://help.instagram.com/581066165581870">Instagram</DisAdres>,{" "}
          <DisAdres href="https://www.facebook.com/terms.php">Facebook</DisAdres>.
        </li>
      </ul>
      <h2>Sorumluluk</h2>
      <p>Araç olduğu gibi sunulur. Platformların kesintisi, kural değişikliği ya da bir yayını kaldırması aracın denetiminde değildir.</p>
      <h2>İletişim</h2>
      <p>
        Sorular için: <Eposta eposta={eposta} />
      </p>
      <section lang="en">
        <h2>In English</h2>
        <p className="mt-4">
          This is a private tool. Only its owner can sign in, and it publishes only to accounts the owner controls and only content the owner has approved. The owner is responsible for the published
          content and follows the terms of each platform. The tool is provided as is.
        </p>
      </section>
    </YasalSayfa>
  );
}
