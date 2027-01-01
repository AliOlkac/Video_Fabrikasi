import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { gosterilecekHata } from "./hata";
import { yoneticiGerekli } from "./yonetici";

/**
 * Sunucu işleminin ekrana dönen karşılığı. `sira` aynı mesajın ikinci kez de duyurulmasını
 * sağlar. `uyari`: iş bitti ama mesaj kötü haber taşıyor.
 */
export type EylemSonucu<V = unknown> = { tamam: boolean; mesaj: string; ayrintilar: string[]; uyari?: boolean; git?: string; veri?: V; sira: number };

type Cikti<V> = string | { mesaj?: string; uyari?: boolean; git?: string; veri?: V } | void;

/**
 * Bütün sunucu işlemlerinin ortak kabı: önce oturuma bakar, işi yapar, ekranı
 * tazeler; hata olursa okunur bir cümleye çevirir.
 */
export async function eylem<V = unknown>(is: () => Promise<Cikti<V>>, s: { tazele?: boolean } = {}): Promise<EylemSonucu<V>> {
  await yoneticiGerekli();
  const tazele = () => s.tazele !== false && revalidatePath("/", "layout");
  try {
    const c = await is();
    const cikti = typeof c === "string" ? { mesaj: c } : (c ?? {});
    tazele();
    return { tamam: true, mesaj: "", ayrintilar: [], sira: Date.now(), ...cikti };
  } catch (hata) {
    unstable_rethrow(hata);
    // Ekrandaki bilgi eskimiş olabilir; hatayla birlikte son hâli de gelsin.
    tazele();
    return { tamam: false, ...gosterilecekHata(hata), sira: Date.now() };
  }
}

/** Form alanını metin olarak okur. */
export function alan(form: FormData, ad: string): string {
  const d = form.get(ad);
  return typeof d === "string" ? d : "";
}
