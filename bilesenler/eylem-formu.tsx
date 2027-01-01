"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { unstable_isUnrecognizedActionError, unstable_rethrow, useRouter } from "next/navigation";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState, type ComponentProps } from "react";
import type { EylemSonucu } from "@/lib/eylem";
import { useBildir } from "./bildirim";
import { dugmeSinifi, type DugmeTuru } from "./dugme";

type Durum = { bekliyor: boolean; gonderen: string | null };
const Baglam = createContext<Durum>({ bekliyor: false, gonderen: null });

type Ozellik = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  eylem: (form: FormData) => Promise<EylemSonucu>;
  /** Formla birlikte giden sabit değerler */
  gizli?: Record<string, string | number>;
  /** İşlem başarılı olunca */
  bitince?: (sonuc: EylemSonucu) => void;
};

/** İşlemi çağırır. Bağlantı koparsa sayfa çökmez, yazılanlar durur. */
async function cagir(eylem: Ozellik["eylem"], form: FormData): Promise<EylemSonucu> {
  try {
    return await eylem(form);
  } catch (hata) {
    unstable_rethrow(hata);
    const mesaj = unstable_isUnrecognizedActionError(hata) ? "Panel güncellendi. Sayfayı yenileyip yeniden dene." : "Panele ulaşılamadı. İnternet bağlantına bakıp yeniden dene.";
    return { tamam: false, mesaj, ayrintilar: [], sira: Date.now() };
  }
}

/** Bu süreden kısa görünen hata okunmamış sayılır. */
const OKUMA_MS = 1500;

/** Sunucu işlemini çağıran form. Hatayı formun içinde, başarıyı alttaki bildirimde gösterir. */
export function EylemFormu({ eylem, gizli, bitince, children, ...p }: Ozellik) {
  const [gonderen, setGonderen] = useState<string | null>(null);
  const bildir = useBildir();
  const yol = useRouter();
  const sonHata = useRef<{ mesaj: string; an: number } | null>(null);

  // Sonuç burada işlenir, sonraki çizimde değil: işlem ekranı tazeleyip formu
  // yenisiyle değiştirebilir, o zaman mesaj da yönlendirme de kaybolurdu.
  const [sonuc, calistir, bekliyor] = useActionState<EylemSonucu | null, FormData>(async (_, form) => {
    const s = await cagir(eylem, form);
    sonHata.current = s.tamam ? null : { mesaj: s.mesaj, an: Date.now() };
    if (s.tamam) {
      if (s.mesaj) bildir(s.mesaj, s.uyari ? "hata" : "tamam");
      // Tazelenen ekranla birlikte görünsün; arada eski bilgi bir an geri gelmesin.
      startTransition(() => {
        bitince?.(s);
        if (s.git) yol.push(s.git);
      });
    }
    return s;
  }, null);

  // Tazeleme, hatayı okunmadan götürürse hata alttaki bildirimde görünür.
  useEffect(() => {
    return () => {
      const h = sonHata.current;
      sonHata.current = null;
      if (h && Date.now() - h.an < OKUMA_MS) bildir(h.mesaj, "hata");
    };
  }, [bildir]);

  return (
    <form
      {...p}
      action={calistir}
      onSubmit={(e) => {
        // Hata olduğunda yazılanlar silinmesin diye gönderim elle yapılır.
        e.preventDefault();
        if (bekliyor) return;
        const dugme = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const form = new FormData(e.currentTarget, dugme);
        setGonderen(dugme?.value || null);
        startTransition(() => calistir(form));
      }}
    >
      {Object.entries(gizli ?? {}).map(([ad, deger]) => (
        <input key={ad} type="hidden" name={ad} value={deger} />
      ))}
      <Baglam value={{ bekliyor, gonderen }}>{children}</Baglam>
      {sonuc && !sonuc.tamam && !bekliyor && <HataKutusu key={sonuc.sira} mesaj={sonuc.mesaj} ayrintilar={sonuc.ayrintilar} odakla />}
    </form>
  );
}

/** `odakla`: ekran dışında kalmasın; kutu görünür yere kaydırılır ve ekran okuyucu oradan sürer. */
export function HataKutusu({ mesaj, ayrintilar = [], odakla }: { mesaj: string; ayrintilar?: string[]; odakla?: boolean }) {
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!odakla) return;
    kutu.current?.focus({ preventScroll: true });
    kutu.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [odakla]);
  return (
    <div ref={kutu} role="alert" tabIndex={-1} className="belir mt-4 flex gap-3 rounded-alan bg-kirmizi-zemin p-4 text-metin outline-none">
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-kirmizi" />
      <div className="min-w-0">
        <p className="font-semibold">{mesaj}</p>
        {ayrintilar.length > 0 && (
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-kucuk">
            {ayrintilar.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type GonderOzelligi = ComponentProps<"button"> & { tur?: DugmeTuru; kucuk?: boolean; bekleyen?: string };

export function GonderDugmesi({ tur, kucuk, className, children, bekleyen, disabled, ...p }: GonderOzelligi) {
  const { bekliyor, gonderen } = useContext(Baglam);
  const bu = bekliyor && (gonderen === null || gonderen === (p.value ?? null));
  return (
    <button type="submit" className={dugmeSinifi(tur, kucuk, className)} disabled={disabled || bekliyor} {...p}>
      {bu && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
      {bu && bekleyen ? bekleyen : children}
    </button>
  );
}
