"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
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

/** Sunucu işlemini çağıran form. Hatayı formun içinde, başarıyı alttaki bildirimde gösterir. */
export function EylemFormu({ eylem, gizli, bitince, children, ...p }: Ozellik) {
  const [sonuc, calistir, bekliyor] = useActionState<EylemSonucu | null, FormData>((_, form) => eylem(form), null);
  const [gonderen, setGonderen] = useState<string | null>(null);
  const bildir = useBildir();
  const yol = useRouter();
  const islenen = useRef(0);

  useEffect(() => {
    if (!sonuc || sonuc.sira === islenen.current) return;
    islenen.current = sonuc.sira;
    if (!sonuc.tamam) return;
    if (sonuc.mesaj) bildir(sonuc.mesaj);
    if (sonuc.git) yol.push(sonuc.git);
    bitince?.(sonuc);
  }, [sonuc, bildir, yol, bitince]);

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
      {sonuc && !sonuc.tamam && !bekliyor && <HataKutusu key={sonuc.sira} mesaj={sonuc.mesaj} ayrintilar={sonuc.ayrintilar} />}
    </form>
  );
}

export function HataKutusu({ mesaj, ayrintilar = [] }: { mesaj: string; ayrintilar?: string[] }) {
  return (
    <div role="alert" className="belir mt-4 flex gap-3 rounded-alan bg-kirmizi-zemin p-4 text-metin">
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
