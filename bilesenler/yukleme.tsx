"use client";

import { CircleCheck, FileVideo, LoaderCircle, TriangleAlert, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useId, useRef, useState } from "react";
import { yuklemeyiBaslat, yuklemeyiBirak, yuklemeyiBitir } from "@/app/(panel)/videolar/eylemler";
import { boyutMetni, EN_BUYUK_VIDEO, MB } from "@/lib/boyut";
import { dugmeSinifi } from "./dugme";
import { useKapanmaUyarisi } from "./kapanma-uyarisi";
import { kareleriAl } from "./kare";
import { kareleriGonder } from "./kare-tamamla";

/**
 * Yüklemeler panelin düzeninde yaşar: başka sayfaya geçince durmaz, ilerleme
 * köşedeki kutuda görünür. Dosya sunucudan geçmeden doğrudan depoya gider.
 */

/** Bundan büyük dosyalar parça parça gider; bağlantı koparsa yalnızca o parça yeniden yüklenir. */
const PARCALI = 100 * MB;
/** Bu kadar süre hiç ilerlemeyen yükleme, bağlantıyı bekliyor sayılır. */
const DURGUN_MS = 15_000;
/** Bu kadar süre ilerlemeyen yükleme kesilip baştan gönderilir; kitaplığın kendi denemeleri dakikalarca aralanabiliyor. */
const TAKILDI_MS = 60_000;

type Is = {
  no: number;
  ad: string;
  asama: "sirada" | "yukleniyor" | "denetleniyor" | "bitti" | "hata";
  yuzde: number;
  /** İlerlemiyor: internet gitti ya da çok yavaşladı */
  durgun?: boolean;
  mesaj?: string;
  videoId?: string;
  /** Bitince açılacak forma taşınan ek adres bilgisi */
  ek?: string;
};
type Baglam = { ekle: (dosyalar: Iterable<File>, markaId?: string, ek?: string) => void };
const YuklemeBaglami = createContext<Baglam>({ ekle: () => {} });

const cevrimiciOlunca = (sinyal: AbortSignal) =>
  new Promise<void>((tamam) => {
    if (navigator.onLine || sinyal.aborted) return tamam();
    window.addEventListener("online", () => tamam(), { once: true, signal: sinyal });
    sinyal.addEventListener("abort", () => tamam(), { once: true });
  });

function dosyaTuru(d: File): string | null {
  if (/\.(mov|qt)$/i.test(d.name) || d.type === "video/quicktime") return "video/quicktime";
  if (/\.(mp4|m4v)$/i.test(d.name) || d.type === "video/mp4") return "video/mp4";
  return null;
}

export function YuklemeSaglayici({ children }: { children: React.ReactNode }) {
  const [isler, setIsler] = useState<Is[]>([]);
  const sayac = useRef(0);
  const kuyruk = useRef<Promise<void>>(Promise.resolve());
  const kesiciler = useRef(new Map<number, AbortController>());
  const yol = useRouter();

  const degis = useCallback((no: number, y: Partial<Is>) => setIsler((l) => l.map((i) => (i.no === no ? { ...i, ...y } : i))), []);
  const vazgec = useCallback((no: number) => {
    kesiciler.current.get(no)?.abort();
    setIsler((l) => l.filter((i) => i.no !== no));
  }, []);

  /** Dosyayı gönderir; bağlantı gidip gelirse kaldığı yerden ya da baştan sürdürür. */
  const gonder = useCallback(
    async (no: number, id: string, hedef: string, dosya: File, tur: string, vazgecildi: AbortSignal) => {
      const { uploadPresigned } = await import("@vercel/blob/client");
      for (;;) {
        const kes = new AbortController();
        const birak = () => kes.abort();
        vazgecildi.addEventListener("abort", birak);
        let takildi = false;
        let son = Date.now();
        const nobet = setInterval(() => {
          const gecen = Date.now() - son;
          degis(no, { durgun: gecen > DURGUN_MS || !navigator.onLine });
          // İnternet yokken beklemenin anlamı var; geldikten sonra hâlâ ilerlemiyorsa baştan başlanır.
          if (!navigator.onLine) son = Date.now() - DURGUN_MS;
          else if (gecen > TAKILDI_MS) {
            takildi = true;
            kes.abort();
          }
        }, 3000);
        try {
          await uploadPresigned(hedef, dosya, {
            access: "public",
            handleUploadUrl: "/api/yukleme",
            clientPayload: id,
            contentType: tur,
            multipart: dosya.size > PARCALI,
            abortSignal: kes.signal,
            onUploadProgress: ({ percentage }) => {
              son = Date.now();
              degis(no, { yuzde: Math.min(99, Math.round(percentage)), durgun: false });
            },
          });
          return;
        } catch (hata) {
          if (vazgecildi.aborted || (!takildi && navigator.onLine)) throw hata;
          await cevrimiciOlunca(vazgecildi);
          vazgecildi.throwIfAborted();
        } finally {
          clearInterval(nobet);
          vazgecildi.removeEventListener("abort", birak);
        }
      }
    },
    [degis],
  );

  const yukle = useCallback(
    async (no: number, dosya: File, tur: string, markaId?: string) => {
      const kesici = kesiciler.current.get(no)!;
      if (kesici.signal.aborted) return;
      const hata = (mesaj: string) => degis(no, { asama: "hata", mesaj });
      let yarim: string | null = null;
      try {
        const yer = await yuklemeyiBaslat({ ad: dosya.name, tur, boyut: dosya.size, markaId });
        if (!yer.tamam || !yer.veri) return hata(yer.mesaj);
        const { id, yol: hedef } = yer.veri;
        yarim = id;
        degis(no, { asama: "yukleniyor", videoId: id });
        const kareler = await kareleriAl(dosya);
        kesici.signal.throwIfAborted();
        await gonder(no, id, hedef, dosya, tur, kesici.signal);
        yarim = null;
        degis(no, { asama: "denetleniyor", yuzde: 100 });
        const sonuc = await yuklemeyiBitir(id);
        if (!sonuc.tamam) return hata(sonuc.mesaj);
        if (kareler) await kareleriGonder(id, kareler);
        degis(no, { asama: "bitti" });
        yol.refresh();
      } catch {
        // Dosya depoya ulaşmış, yalnızca yanıtı yolda kaybolmuş olabilir.
        if (yarim && !kesici.signal.aborted && (await yuklemeyiBitir(yarim).catch(() => null))?.tamam) {
          degis(no, { asama: "bitti", yuzde: 100 });
          return yol.refresh();
        }
        // Yarım kalan dosya depoda yer ayırmaya devam etmesin; sorun depodaysa nedenini de öğreniriz.
        const neden = yarim ? await yuklemeyiBirak(yarim).catch(() => null) : null;
        hata(neden?.mesaj ?? (yarim ? "Bağlantı koptu. Dosyayı yeniden seçip dene." : "Bağlantı koptu. Videolar sayfasını yenile; dosya depoya ulaştıysa orada görünür."));
      }
    },
    [degis, gonder, yol],
  );

  const ekle = useCallback(
    (dosyalar: Iterable<File>, markaId?: string, ek?: string) => {
      for (const dosya of dosyalar) {
        const no = ++sayac.current;
        const tur = dosyaTuru(dosya);
        const mesaj = !tur
          ? "Yalnızca MP4 ve MOV videoları yüklenebilir."
          : dosya.size > EN_BUYUK_VIDEO
            ? `Video en fazla ${boyutMetni(EN_BUYUK_VIDEO)} olabilir.`
            : dosya.size === 0
              ? "Dosya boş."
              : undefined;
        setIsler((l) => [...l, { no, ad: dosya.name.replace(/\.[^.]+$/, ""), asama: mesaj ? "hata" : "sirada", yuzde: 0, mesaj, ek }]);
        if (mesaj) continue;
        kesiciler.current.set(no, new AbortController());
        // Sırayla yüklenir; aynı anda birden çok büyük dosya bağlantıyı tıkar.
        kuyruk.current = kuyruk.current.then(() => yukle(no, dosya, tur!, markaId)).finally(() => kesiciler.current.delete(no));
      }
    },
    [yukle],
  );

  const suruyor = isler.some((i) => i.asama === "sirada" || i.asama === "yukleniyor" || i.asama === "denetleniyor");
  useKapanmaUyarisi(suruyor);

  return (
    <YuklemeBaglami value={{ ekle }}>
      {children}
      {isler.length > 0 && (
        <section
          aria-label="Yüklemeler"
          className="belir fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-40 rounded-kart border border-cizgi bg-yuzey shadow-[0_12px_40px_rgb(0_0_0/0.22)] sm:left-auto sm:w-[380px] lg:right-6 lg:bottom-6"
        >
          <div className="flex items-center justify-between gap-3 py-2 pr-2 pl-5">
            <h2 className="text-govde font-extrabold">{suruyor ? "Video yükleniyor" : "Yüklemeler"}</h2>
            {suruyor ? (
              <span className="px-3 text-kucuk text-ikincil">Sayfayı kapatma</span>
            ) : (
              <button type="button" onClick={() => setIsler([])} aria-label="Yükleme kutusunu kapat" className="grid size-11 place-items-center rounded-alan text-ikincil hover:text-metin">
                <X aria-hidden className="size-5" />
              </button>
            )}
          </div>
          <ul className="satirlar max-h-[40vh] overflow-y-auto border-t border-cizgi" aria-live="polite">
            {isler.map((i) => (
              <li key={i.no} className="flex items-start gap-3 px-5 py-3.5">
                <Simge asama={i.asama} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{i.ad}</p>
                  {i.asama === "yukleniyor" && (
                    <div className="mt-2 flex items-center gap-3">
                      <div
                        role="progressbar"
                        aria-label={`${i.ad} yükleniyor`}
                        aria-valuenow={i.yuzde}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 flex-1 overflow-hidden rounded-full bg-cizgi"
                      >
                        <div className="h-full origin-left rounded-full bg-ana transition-transform duration-300" style={{ transform: `scaleX(${i.yuzde / 100})` }} />
                      </div>
                      <span className="w-11 text-right text-kucuk tabular-nums">%{i.yuzde}</span>
                    </div>
                  )}
                  {i.asama === "yukleniyor" && i.durgun && <p className="mt-1.5 text-kucuk text-kehribar">Bağlantı bekleniyor. Gelince kendiliğinden sürer.</p>}
                  {i.asama === "sirada" && <p className="text-kucuk text-ikincil">Sırada</p>}
                  {i.asama === "denetleniyor" && <p className="text-kucuk text-ikincil">Son denetim yapılıyor</p>}
                  {i.asama === "hata" && <p className="text-kucuk text-kirmizi">{i.mesaj}</p>}
                  {i.asama === "bitti" && (
                    <p className="text-kucuk">
                      Hazır.{" "}
                      <Link href={`/paylasimlar/yeni?video=${i.videoId}${i.ek ? `&${i.ek}` : ""}`} className="bag">
                        Paylaşım hazırla
                      </Link>
                    </p>
                  )}
                </div>
                {(i.asama === "sirada" || i.asama === "yukleniyor") && (
                  <button
                    type="button"
                    onClick={() => vazgec(i.no)}
                    aria-label={`Yüklemeyi iptal et: ${i.ad}`}
                    className="-my-2 -mr-3 grid size-11 shrink-0 place-items-center rounded-alan text-ikincil hover:text-metin"
                  >
                    <X aria-hidden className="size-5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </YuklemeBaglami>
  );
}

function Simge({ asama }: { asama: Is["asama"] }) {
  if (asama === "bitti") return <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-yesil" />;
  if (asama === "hata") return <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-kirmizi" />;
  if (asama === "sirada") return <FileVideo aria-hidden className="mt-0.5 size-5 shrink-0 text-ikincil" />;
  return <LoaderCircle aria-hidden className="mt-0.5 size-5 shrink-0 animate-spin text-ikincil" />;
}

/** Dosya seçme düğmesi. `genis` verilirse sürükleyip bırakılabilen geniş kutu olur. */
export function VideoYukle({ markaId, ek, genis = false, tur = "ana" }: { markaId?: string; ek?: string; genis?: boolean; tur?: "ana" | "cerceve" }) {
  const { ekle } = useContext(YuklemeBaglami);
  const [uzerinde, setUzerinde] = useState(false);
  const id = useId();
  const girdi = (
    <input
      id={id}
      type="file"
      accept="video/mp4,video/quicktime,.mp4,.mov,.m4v"
      multiple
      className="peer sr-only"
      onChange={(e) => {
        ekle(e.target.files ?? [], markaId, ek);
        e.target.value = "";
      }}
    />
  );
  if (!genis) {
    return (
      <span className="inline-flex">
        {girdi}
        <label htmlFor={id} className={dugmeSinifi(tur, false, "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--odak)]")}>
          <Upload aria-hidden className="size-5" />
          Video yükle
        </label>
      </span>
    );
  }
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setUzerinde(true);
      }}
      onDragLeave={() => setUzerinde(false)}
      onDrop={(e) => {
        e.preventDefault();
        setUzerinde(false);
        ekle(e.dataTransfer.files, markaId, ek);
      }}
      className={`rounded-kart border-2 border-dashed px-6 py-12 text-center transition-colors ${uzerinde ? "border-metin bg-yuzey" : "border-cizgi-koyu"}`}
    >
      {girdi}
      <h2 className="text-bolum">
        <span className="pointer-coarse:hidden">Videonu buraya bırak</span>
        <span className="hidden pointer-coarse:inline">Videonu yükle</span>
      </h2>
      <p className="mx-auto mt-2 mb-6 max-w-[46ch] text-ikincil">MP4 ya da MOV, en fazla 1 GB. Claude&apos;dan da ekleyebilirsin: &quot;bu videoyu panele yükle&quot; demen yeterli.</p>
      <label htmlFor={id} className={dugmeSinifi("ana", false, "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--odak)]")}>
        <Upload aria-hidden className="size-5" />
        Dosya seç
      </label>
    </div>
  );
}
