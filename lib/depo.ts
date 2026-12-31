import { del, head, issueSignedToken, presignUrl, put, BlobNotFoundError } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { rastgele } from "./guvenlik/sifreleme";

/**
 * Video ve kapak dosyaları Vercel Blob'da durur. Adresler herkese açıktır ama
 * tahmin edilemez; Instagram videoyu bu adresten kendisi çeker.
 * Başka bir depoya geçmek gerekirse değişecek tek dosya budur.
 */

export const MB = 1024 * 1024;
export const EN_BUYUK_VIDEO = 1024 * MB;
export const EN_BUYUK_KAPAK = 5 * MB;
/** Vercel'in ücretsiz planında deponun toplam yeri. Aşılırsa Vercel depoyu kilitler. */
export const EN_BUYUK_DEPO = 1024 * MB;
export const VIDEO_TURLERI = ["video/mp4", "video/quicktime"] as const;
export const KAPAK_TURLERI = ["image/jpeg", "image/png", "image/webp"] as const;

/** Videonun depodaki yolu. Rastgele parça sayesinde adres tahmin edilemez. */
export function videoYolu(videoId: string, tur: string): string {
  return `video/${videoId}/${rastgele(12)}.${tur === "video/quicktime" ? "mov" : "mp4"}`;
}

/** Kapak ve kare özeti resimlerinin yolu */
export function kapakYolu(videoId: string, tur: string): string {
  const uzanti = tur === "image/png" ? "png" : tur === "image/webp" ? "webp" : "jpg";
  return `kapak/${videoId}/${rastgele(9)}.${uzanti}`;
}

export type DepodakiDosya = { url: string; yol: string; boyut: number; tur: string };

export async function dosyaBilgisi(yol: string): Promise<DepodakiDosya | null> {
  try {
    const b = await head(yol);
    return { url: b.url, yol: b.pathname, boyut: b.size, tur: b.contentType };
  } catch (hata) {
    if (hata instanceof BlobNotFoundError) return null;
    throw hata;
  }
}

/** Yalnızca bu dosyaya yazabilen, süreli yükleme adresi üretir. */
export async function yuklemeAdresi(yol: string, tur: string, enBuyuk: number, dakika: number): Promise<{ adres: string; bitis: Date }> {
  const bitis = Date.now() + dakika * 60_000;
  const sinir = { validUntil: bitis, allowedContentTypes: [tur], maximumSizeInBytes: enBuyuk };
  const jeton = await issueSignedToken({ pathname: yol, operations: ["put"], ...sinir });
  // Üzerine yazmaya izin verilmez: onaylanan video sonradan değiştirilemez.
  const { presignedUrl } = await presignUrl(jeton, {
    operation: "put",
    pathname: yol,
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: false,
    ...sinir,
  });
  return { adres: presignedUrl, bitis: new Date(bitis) };
}

/**
 * Panelden yüklenen video sunucudan geçmez, tarayıcı doğrudan depoya yazar.
 * `izin` yalnızca önceden yeri açılmış dosya için onay verir.
 */
export async function tarayiciYuklemesi(istek: Request, govde: HandleUploadPresignedBody, izin: (yol: string, videoId: string | null) => Promise<{ tur: string; dakika: number }>): Promise<unknown> {
  return handleUploadPresigned({
    body: govde,
    request: istek,
    // Tamamlanma bildirimi kullanılmıyor (yükleme bitince dosyaya biz bakıyoruz) ama kitaplık boş anahtarı kabul etmiyor.
    webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY ?? "kullanilmiyor",
    getSignedToken: async (yol, videoId) => {
      const { tur, dakika } = await izin(yol, videoId);
      const sinir = { validUntil: Date.now() + dakika * 60_000, allowedContentTypes: [tur], maximumSizeInBytes: EN_BUYUK_VIDEO };
      return {
        token: await issueSignedToken({ pathname: yol, operations: ["put"], ...sinir }),
        urlOptions: { access: "public", addRandomSuffix: false, allowOverwrite: false, ...sinir },
      };
    },
  });
}

export async function dosyaYaz(yol: string, govde: ReadableStream | Buffer, tur: string): Promise<DepodakiDosya> {
  const parcali = !(govde instanceof Buffer);
  const b = await put(yol, govde, { access: "public", contentType: tur, addRandomSuffix: false, multipart: parcali });
  const bilgi = await dosyaBilgisi(b.pathname);
  return { url: b.url, yol: b.pathname, boyut: bilgi?.boyut ?? 0, tur };
}

export async function dosyaSil(yollar: (string | null | undefined)[]): Promise<void> {
  const dolu = yollar.filter((y): y is string => Boolean(y));
  if (dolu.length) await del(dolu);
}

/** Dosyayı verilen bayttan sonuna kadar akış olarak açar. */
export async function dosyaAkisi(url: string, bas: number, zamanAsimiMs: number): Promise<ReadableStream<Uint8Array>> {
  const yanit = await fetch(url, {
    headers: { ...(bas > 0 ? { range: `bytes=${bas}-` } : {}), "accept-encoding": "identity" },
    cache: "no-store",
    signal: AbortSignal.timeout(zamanAsimiMs),
  });
  if (!yanit.body || yanit.status !== (bas > 0 ? 206 : 200)) {
    await yanit.body?.cancel().catch(() => {});
    throw new Error(`Video dosyası okunamadı (HTTP ${yanit.status}).`);
  }
  return yanit.body;
}

/** Küçük bir dosyanın (kapak, kare özeti) tamamını okur. */
export async function dosyaOku(url: string, enBuyuk: number): Promise<{ veri: Buffer; tur: string }> {
  const yanit = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!yanit.ok || Number(yanit.headers.get("content-length") ?? 0) > enBuyuk) {
    await yanit.body?.cancel().catch(() => {});
    throw new Error(`Dosya okunamadı (HTTP ${yanit.status}).`);
  }
  return { veri: Buffer.from(await yanit.arrayBuffer()), tur: yanit.headers.get("content-type") ?? "image/jpeg" };
}

/** Dosyanın bir parçasını okur. Büyük video belleğe tümüyle alınmaz. */
export async function parcaOku(url: string, bas: number, son: number): Promise<Uint8Array<ArrayBuffer>> {
  const yanit = await fetch(url, {
    headers: { range: `bytes=${bas}-${son}`, "accept-encoding": "identity" },
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  });
  if (yanit.status !== 206 && !(yanit.status === 200 && bas === 0)) {
    await yanit.body?.cancel().catch(() => {});
    throw new Error(`Video dosyası okunamadı (HTTP ${yanit.status}).`);
  }
  const beklenen = son - bas + 1;
  const veri = new Uint8Array(await yanit.arrayBuffer());
  // Sunucu aralık isteğini yok sayıp dosyanın tamamını gönderdiyse baştan kes.
  return veri.byteLength > beklenen ? veri.slice(0, beklenen) : veri;
}
