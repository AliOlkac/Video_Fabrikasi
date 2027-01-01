import { IsKurali } from "./hata";

/** Yerel bir kitaplık olduğu için yalnızca bir resim çevrilirken yüklenir. */
const cevirici = async () => (await import("sharp")).default;

/** YouTube küçük resmi en çok 2 MB kabul eder: https://developers.google.com/youtube/v3/docs/thumbnails/set */
const EN_BUYUK_KAPAK_CIKTISI = 1_900_000;
const EN_UZUN_KENAR = 1920;
/** Küçük bir dosyaya sığdırılmış dev bir resim sunucunun belleğini doldurmasın. */
const EN_COK_PIKSEL = 60_000_000;

/**
 * Kapağı bütün platformların kabul ettiği biçime getirir. Instagram yalnızca JPG
 * alır: https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
 */
export async function kapagaCevir(resim: Buffer, tur: string): Promise<Buffer> {
  if (tur === "image/jpeg" && resim.byteLength <= EN_BUYUK_KAPAK_CIKTISI) return resim;
  const sharp = await cevirici();
  try {
    const { data, info } = await sharp(resim, { limitInputPixels: EN_COK_PIKSEL })
      .rotate()
      .resize({ width: EN_UZUN_KENAR, height: EN_UZUN_KENAR, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    let cikti = resim;
    for (const nitelik of [88, 76, 60]) {
      cikti = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
        .jpeg({ quality: nitelik })
        .toBuffer();
      if (cikti.byteLength <= EN_BUYUK_KAPAK_CIKTISI) break;
    }
    return cikti;
  } catch {
    throw new IsKurali("Bu resim açılamadı. JPG, PNG ya da WebP türünde başka bir resim ver.");
  }
}

/** Resmi verilen dosya boyutuna sığana kadar küçültür; açılamıyorsa null döner. */
export async function sigdir(resim: Buffer, enBuyuk: number): Promise<Buffer | null> {
  if (resim.byteLength <= enBuyuk) return resim;
  const sharp = await cevirici();
  try {
    for (const [kenar, nitelik] of [
      [1200, 68],
      [960, 62],
      [720, 55],
    ] as const) {
      const cikti = await sharp(resim, { limitInputPixels: EN_COK_PIKSEL }).resize({ width: kenar, height: kenar, fit: "inside", withoutEnlargement: true }).jpeg({ quality: nitelik }).toBuffer();
      if (cikti.byteLength <= enBuyuk) return cikti;
    }
  } catch {
    // Bozuk ya da tanınmayan resim: yazıyla devam edilir.
  }
  return null;
}
