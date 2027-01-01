import { veritabaniArizasiMi } from "./db/ariza";

/**
 * Mesajı ekranda ve Claude'da aynen gösterilebilecek hata. Bunun dışındaki
 * hatalar (veritabanı, ağ, kod) gizli bilgi taşıyabilir; olduğu gibi gösterilmez.
 */
export class AcikHata extends Error {}

/**
 * Yapılamayan işin nedeni. Mesaj hem panelde yöneticiye hem Claude'a aynen
 * gösterilir; bu yüzden ne yapılacağını söyleyen Türkçe bir cümledir.
 */
export class IsKurali extends AcikHata {
  readonly ayrintilar: string[];
  constructor(mesaj: string, ayrintilar: string[] = []) {
    super(mesaj);
    this.name = "IsKurali";
    this.ayrintilar = ayrintilar;
  }
}

/** Aynı kaydı başkası değiştirmiş: ekrandaki bilgi eskimiş. */
export class SurumDegisti extends IsKurali {
  constructor() {
    super("Sen bakarken bu paylaşım değişti. Sayfa yenilendi; son hâline bir kez daha bak.");
    this.name = "SurumDegisti";
  }
}

export function hataMetni(hata: unknown): string {
  return hata instanceof Error ? hata.message : String(hata);
}

export type GosterilenHata = { mesaj: string; ayrintilar: string[] };

const VERITABANI_YOK = "Panel veritabanına ulaşamıyor. Birkaç dakika sonra yeniden dene. Sürerse Vercel'de Storage sayfasından Neon'a bak: projeyle bağı kopmuş ya da ücretsiz süresi dolmuş olabilir.";

/** Kullanıcıya ve Claude'a gösterilecek karşılık. Bilinmeyen hatanın aslı yalnızca sunucu kaydına yazılır. */
export function gosterilecekHata(hata: unknown): GosterilenHata {
  if (hata instanceof AcikHata) return { mesaj: hata.message, ayrintilar: hata instanceof IsKurali ? hata.ayrintilar : [] };
  const kod = Math.random().toString(36).slice(2, 8).toUpperCase();
  if (veritabaniArizasiMi(hata)) {
    console.error(`Veritabanına ulaşılamadı [${kod}]:`, hata);
    return { mesaj: VERITABANI_YOK, ayrintilar: [] };
  }
  console.error(`Beklenmeyen hata [${kod}]:`, hata);
  return {
    mesaj: "Beklenmeyen bir sorun oldu. Videoların ve planların yerinde duruyor; biraz sonra yeniden dene.",
    ayrintilar: [`Sürerse Vercel kayıtlarında şu kodu ara: ${kod}`],
  };
}
