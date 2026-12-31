"use client";

import { LogOut } from "lucide-react";
import { useTransition } from "react";
import { cikisYap } from "@/app/giris/eylem";
import { Dugme } from "@/bilesenler/dugme";

export function CikisDugmesi() {
  const [bekliyor, basla] = useTransition();
  return (
    <Dugme
      tur="cerceve"
      disabled={bekliyor}
      onClick={() =>
        basla(async () => {
          await cikisYap();
          // Bellekte duran sayfalar da gitsin diye panel baştan yüklenir.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/giris");
        })
      }
    >
      <LogOut aria-hidden className="size-5" />
      Çıkış yap
    </Dugme>
  );
}
