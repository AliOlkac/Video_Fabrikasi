import { EN_BUYUK_VIDEO } from "@/lib/boyut";
import { tarayiciYuklemesi } from "@/lib/depo";
import { gosterilecekHata, IsKurali } from "@/lib/hata";
import { videoGetir } from "@/lib/videolar";
import { yoneticiMi } from "@/lib/yonetici";

/** Panel, yüklenecek video için süreli yazma adresini buradan alır. */
export async function POST(istek: Request) {
  if (!(await yoneticiMi())) return Response.json({ error: "Oturum kapanmış. Yeniden giriş yap." }, { status: 401 });
  try {
    const govde = await istek.json();
    if (govde?.type !== "blob.generate-presigned-url") return Response.json({ error: "Geçersiz istek." }, { status: 400 });
    return Response.json(
      await tarayiciYuklemesi(istek, govde, async (yol, videoId) => {
        const v = videoId ? await videoGetir(videoId) : null;
        if (!v || v.durum !== "yukleniyor" || v.dosyaYolu !== yol || !v.tur) throw new IsKurali("Bu dosya için açılmış bir yükleme yok.");
        // Adres yalnızca yeri ayrılmış dosyayı alır; daha büyüğü depo sınırını aşabilirdi.
        return { tur: v.tur, dakika: 180, enBuyuk: v.boyut ?? EN_BUYUK_VIDEO };
      }),
    );
  } catch (hata) {
    return Response.json({ error: gosterilecekHata(hata).mesaj }, { status: 400 });
  }
}
