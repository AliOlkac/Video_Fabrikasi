import { ayarOku } from "@/lib/ayarlar";
import { DugmeBag } from "./dugme";
import { Uyari } from "./parcalar";

/** Platformlara verilen gizlilik sayfasında ad ve e-posta boş kalmasın. */
export async function IletisimUyarisi() {
  const [ad, eposta] = await Promise.all([ayarOku("sahipAdi"), ayarOku("sahipEposta")]);
  if (ad && eposta) return null;
  return (
    <Uyari ton="uyari" baslik="Önce adını ve iletişim e-postanı yaz">
      <p>Aşağıdaki sayfaları platform açıp okur; şu anda {ad ? "e-posta adresin" : eposta ? "adın" : "adın ve e-posta adresin"} boş görünüyor. Yazdıkların bu sayfalarda herkese açık olur.</p>
      <DugmeBag href="/ayarlar#iletisim" tur="cerceve" kucuk className="mt-3">
        Ayarlar&apos;da yaz
      </DugmeBag>
    </Uyari>
  );
}
