import { BlobAccessError, BlobError, BlobNotFoundError, BlobServiceNotAvailable, BlobStoreNotFoundError, BlobStoreSuspendedError, del, head, issueSignedToken, presignUrl, put } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { MB } from "./boyut";
import { rastgele } from "./guvenlik/sifreleme";
import { AcikHata, hataMetni } from "./hata";

/**
 * Video ve kapak dosyaları Vercel Blob'da durur. Adresler herkese açıktır ama
 * tahmin edilemez; Instagram videoyu bu adresten kendisi çeker.
 * Başka bir depoya geçmek gerekirse değişecek tek dosya budur.
 */

/** Tarayıcının küçültüp gönderdiği kapak */
export const EN_BUYUK_KAPAK = 5 * MB;
/** İnternetten indirilen kapak; üretim araçlarının PNG dosyaları büyük olabiliyor. Küçültülüp JPG olarak saklanır. */
export const EN_BUYUK_RESIM = 20 * MB;

export const VIDEO_TURLERI = ["video/mp4", "video/quicktime"] as const;
export const KAPAK_TURLERI = ["image/jpeg", "image/png", "image/webp"] as const;

/** Videonun depodaki yolu. Rastgele parça sayesinde adres tahmin edilemez. */
export function videoYolu(videoId: string, tur: string): string {
  return `video/${videoId}/${rastgele(12)}.${tur === "video/quicktime" ? "mov" : "mp4"}`;
}

/** Kapak ve kare özeti resimlerinin yolu */
export function kapakYolu(videoId: string): string {
  return `kapak/${videoId}/${rastgele(9)}.jpg`;
}

/** Deponun kendisi çalışmıyor. Mesaj, sahibinin Vercel'de ne yapacağını söyler. */
export class DepoHatasi extends AcikHata {}

const OKUNAMADI = "Video deposundaki dosya okunamadı. Kurulum sayfasındaki Video deposu satırı nedenini söyler.";
const YANITSIZ = "Vercel'in video deposu şu anda yanıt vermiyor. Birkaç dakika sonra yeniden dene.";

/** Depo yanıt vermeyince kitaplık dakikalarca yeniden dener; bir sayfa ya da araç o kadar beklemesin. */
const enCok = (ms: number) => ({ abortSignal: AbortSignal.timeout(ms) });
const KISA_MS = 15_000;
const RESIM_MS = 60_000;

function depoHatasi(hata: unknown): DepoHatasi | null {
  if (hata instanceof BlobStoreSuspendedError) {
    return new DepoHatasi(
      "Vercel video deposunu durdurmuş. Genelde ücretsiz planın sınırı (1 GB yer ya da ayda 10 GB indirme) aşılınca olur ve 30 gün sürebilir. Vercel'de Storage sayfasından durumuna bak; planı yükseltince hemen açılır.",
    );
  }
  if (hata instanceof BlobStoreNotFoundError) {
    return new DepoHatasi("Video deposu Vercel'de bulunamadı; silinmiş ya da projeyle bağı kopmuş. Vercel'de Storage sayfasından depoyu projeye bağla, sonra Redeploy de.");
  }
  if (hata instanceof BlobAccessError) {
    return new DepoHatasi("Panelin video deposuna izni yok. Vercel'de Storage sayfasından depoyu bu projeye yeniden bağla, sonra Redeploy de.");
  }
  if (hata instanceof BlobServiceNotAvailable || (hata instanceof Error && hata.name === "TimeoutError")) return new DepoHatasi(YANITSIZ);
  if (hata instanceof BlobError && /private/i.test(hata.message)) {
    return new DepoHatasi(
      "Video deposu Private açılmış; Instagram videoyu oradan alamaz. Erişim türü sonradan değişmediği için Vercel'de Storage sayfasından erişimi Public olan yeni bir Blob deposu aç, projeye bağla, eskisinin bağını kaldır ve Redeploy de.",
    );
  }
  return null;
}

/** Depo kitaplığının teknik hatasını, çözümünü söyleyen cümleye çevirir. */
async function depoda<T>(is: () => Promise<T>): Promise<T> {
  try {
    return await is();
  } catch (hata) {
    throw depoHatasi(hata) ?? hata;
  }
}

export type DepodakiDosya = { url: string; yol: string; boyut: number; tur: string };

export async function dosyaBilgisi(yol: string): Promise<DepodakiDosya | null> {
  try {
    const b = await head(yol, enCok(KISA_MS));
    return { url: b.url, yol: b.pathname, boyut: b.size, tur: b.contentType };
  } catch (hata) {
    if (hata instanceof BlobNotFoundError) return null;
    throw depoHatasi(hata) ?? hata;
  }
}

/**
 * Depo çalışıyor mu diye yalnızca sorar: olmayan bir dosyaya bakar. Yazma denemesinin
 * aksine ücretsiz planın ayda 2.000 yazma hakkından yemez.
 */
export async function depoyaSor(): Promise<string | null> {
  try {
    await dosyaBilgisi("kontrol/yok.txt");
    return null;
  } catch (hata) {
    if (hata instanceof DepoHatasi) return hata.message;
    console.error("Depoya sorulamadı:", hataMetni(hata));
    return YANITSIZ;
  }
}

/** Depoya küçük bir dosya yazıp okur ve siler. Çalışmıyorsa nedenini, çalışıyorsa null döner. */
export async function depoyuDene(): Promise<string | null> {
  const yol = `kontrol/${rastgele(9)}.txt`;
  try {
    const { url } = await depoda(() => put(yol, "tamam", { access: "public", contentType: "text/plain", addRandomSuffix: false, ...enCok(KISA_MS) }));
    const yanit = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    await yanit.body?.cancel();
    if (!yanit.ok) return "Video deposuna yazılıyor ama dosyalar açılamıyor. Vercel'de Storage sayfasından deponun durumuna bak; erişim türü Public olmalı.";
    return null;
  } catch (hata) {
    if (hata instanceof DepoHatasi) return hata.message;
    console.error("Depo denenemedi:", hataMetni(hata));
    return YANITSIZ;
  } finally {
    await del(yol, enCok(KISA_MS)).catch(() => {});
  }
}

/** Yalnızca bu dosyaya yazabilen, süreli yükleme adresi üretir. */
export async function yuklemeAdresi(yol: string, tur: string, enBuyuk: number, dakika: number): Promise<{ adres: string; bitis: Date }> {
  const bitis = Date.now() + dakika * 60_000;
  const sinir = { validUntil: bitis, allowedContentTypes: [tur], maximumSizeInBytes: enBuyuk };
  const jeton = await depoda(() => issueSignedToken({ pathname: yol, operations: ["put"], ...sinir, ...enCok(KISA_MS) }));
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
export async function tarayiciYuklemesi(
  istek: Request,
  govde: HandleUploadPresignedBody,
  izin: (yol: string, videoId: string | null) => Promise<{ tur: string; dakika: number; enBuyuk: number }>,
): Promise<unknown> {
  return handleUploadPresigned({
    body: govde,
    request: istek,
    // Tamamlanma bildirimi kullanılmıyor (yükleme bitince dosyaya biz bakıyoruz) ama kitaplık boş anahtarı kabul etmiyor.
    webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY ?? "kullanilmiyor",
    getSignedToken: async (yol, videoId) => {
      const { tur, dakika, enBuyuk } = await izin(yol, videoId);
      const sinir = { validUntil: Date.now() + dakika * 60_000, allowedContentTypes: [tur], maximumSizeInBytes: enBuyuk };
      return {
        token: await depoda(() => issueSignedToken({ pathname: yol, operations: ["put"], ...sinir, ...enCok(KISA_MS) })),
        urlOptions: { access: "public", addRandomSuffix: false, allowOverwrite: false, ...sinir },
      };
    },
  });
}

export async function dosyaYaz(yol: string, govde: ReadableStream | Buffer, tur: string, sureMs = RESIM_MS): Promise<DepodakiDosya> {
  const parcali = !(govde instanceof Buffer);
  const b = await depoda(() => put(yol, govde, { access: "public", contentType: tur, addRandomSuffix: false, multipart: parcali, ...enCok(sureMs) }));
  const bilgi = await dosyaBilgisi(b.pathname);
  return { url: b.url, yol: b.pathname, boyut: bilgi?.boyut ?? 0, tur };
}

export async function dosyaSil(yollar: (string | null | undefined)[]): Promise<void> {
  const dolu = yollar.filter((y): y is string => Boolean(y));
  if (dolu.length) await depoda(() => del(dolu, enCok(KISA_MS)));
}

function okunamadi(durum: number): DepoHatasi {
  console.error(`Depodaki dosya okunamadı: HTTP ${durum}`);
  return new DepoHatasi(OKUNAMADI);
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
    throw okunamadi(yanit.status);
  }
  return yanit.body;
}

/** Küçük bir dosyanın (kapak, kare özeti) tamamını okur. */
export async function dosyaOku(url: string, enBuyuk: number): Promise<{ veri: Buffer; tur: string }> {
  const yanit = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!yanit.ok || Number(yanit.headers.get("content-length") ?? 0) > enBuyuk) {
    await yanit.body?.cancel().catch(() => {});
    throw okunamadi(yanit.status);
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
    throw okunamadi(yanit.status);
  }
  const beklenen = son - bas + 1;
  const veri = new Uint8Array(await yanit.arrayBuffer());
  // Sunucu aralık isteğini yok sayıp dosyanın tamamını gönderdiyse baştan kes.
  return veri.byteLength > beklenen ? veri.slice(0, beklenen) : veri;
}
