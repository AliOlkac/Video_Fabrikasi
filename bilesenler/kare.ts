/** Tarayıcıda resim işleri: videodan kare almak ve seçilen resmi küçültmek. */

const EN_UZUN_KENAR = 1920;

function jpeg(tuval: HTMLCanvasElement, nitelik: number): Promise<Blob> {
  return new Promise((tamam, hata) => {
    // Videonun geldiği adres izin vermiyorsa toBlob burada hata verir.
    tuval.toBlob((b) => (b ? tamam(b) : hata(new Error("Kare alınamadı"))), "image/jpeg", nitelik);
  });
}

function tuvale(kaynak: CanvasImageSource, genislik: number, yukseklik: number): Promise<Blob> {
  const oran = Math.min(1, EN_UZUN_KENAR / Math.max(genislik, yukseklik));
  const tuval = document.createElement("canvas");
  tuval.width = Math.round(genislik * oran);
  tuval.height = Math.round(yukseklik * oran);
  tuval.getContext("2d")!.drawImage(kaynak, 0, 0, tuval.width, tuval.height);
  return jpeg(tuval, 0.88);
}

/** Oynatıcıda o an görünen kareyi alır. */
export function gorunenKare(video: HTMLVideoElement): Promise<Blob> {
  return tuvale(video, video.videoWidth, video.videoHeight);
}

const KARE_ADEDI = 6;

/** Açılıştaki karartma gibi neredeyse simsiyah kareler kapak olmasın. */
function karanlikMi(video: HTMLVideoElement): boolean {
  const tuval = document.createElement("canvas");
  tuval.width = tuval.height = 24;
  const cizer = tuval.getContext("2d", { willReadFrequently: true })!;
  cizer.drawImage(video, 0, 0, 24, 24);
  const { data } = cizer.getImageData(0, 0, 24, 24);
  let toplam = 0;
  for (let i = 0; i < data.length; i += 4) toplam += data[i]! + data[i + 1]! + data[i + 2]!;
  return toplam / (24 * 24 * 3) < 14;
}

/**
 * Videodan kapak ile içeriğini anlatan altı karelik bir sayfa çıkarır. Claude
 * videoyu izleyemez, o sayfaya bakar. Tarayıcı videoyu açamıyorsa null döner.
 */
export async function kareleriAl(kaynak: File | string): Promise<{ kapak: Blob; kareler: Blob } | null> {
  const adres = typeof kaynak === "string" ? kaynak : URL.createObjectURL(kaynak);
  const video = document.createElement("video");
  // Başka adresteki videonun karesi ancak böyle okunabilir.
  if (typeof kaynak === "string") video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const bekle = (olay: string) =>
    new Promise<void>((tamam, hata) => {
      const sure = setTimeout(() => hata(new Error("zaman aşımı")), 15_000);
      video.addEventListener(olay, () => (clearTimeout(sure), tamam()), { once: true });
      video.addEventListener("error", () => (clearTimeout(sure), hata(new Error("açılamadı"))), { once: true });
    });
  const git = (saniye: number) => {
    const varildi = bekle("seeked");
    video.currentTime = saniye;
    return varildi;
  };
  try {
    const hazir = bekle("loadeddata");
    video.src = adres;
    await hazir;
    const sure = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    await git(Math.min(1, sure / 3));
    let kapak = karanlikMi(video) ? null : await gorunenKare(video);

    const dikey = video.videoHeight >= video.videoWidth;
    const [sutun, satir] = dikey ? [3, 2] : [2, 3];
    const g = dikey ? 360 : 640;
    const y = Math.round((g * video.videoHeight) / video.videoWidth);
    const tuval = document.createElement("canvas");
    tuval.width = g * sutun;
    tuval.height = y * satir;
    const cizer = tuval.getContext("2d")!;
    cizer.font = "700 24px system-ui, sans-serif";
    cizer.textBaseline = "middle";
    for (let i = 0; i < KARE_ADEDI; i++) {
      const an = ((i + 0.5) / KARE_ADEDI) * sure;
      await git(an);
      const [x0, y0] = [(i % sutun) * g, Math.floor(i / sutun) * y];
      cizer.drawImage(video, x0, y0, g, y);
      const yazi = `${Math.floor(an / 60)}:${String(Math.floor(an % 60)).padStart(2, "0")}`;
      cizer.fillStyle = "rgb(0 0 0 / 0.72)";
      cizer.fillRect(x0, y0, cizer.measureText(yazi).width + 20, 38);
      cizer.fillStyle = "#fff";
      cizer.fillText(yazi, x0 + 10, y0 + 20);
      if (!kapak && !karanlikMi(video)) kapak = await gorunenKare(video);
    }
    return { kapak: kapak ?? (await gorunenKare(video)), kareler: await jpeg(tuval, 0.8) };
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    if (typeof kaynak !== "string") URL.revokeObjectURL(adres);
  }
}

/** Seçilen kapak resmini JPEG'e çevirir ve gerekirse küçültür. */
export async function resmiHazirla(dosya: File): Promise<Blob> {
  const resim = await createImageBitmap(dosya);
  try {
    return await tuvale(resim, resim.width, resim.height);
  } finally {
    resim.close();
  }
}
