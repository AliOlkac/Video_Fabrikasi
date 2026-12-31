"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Ekranı taze tutar. Yayın sürerken birkaç saniyede bir, diğer zamanlarda
 * yalnızca sayfaya geri dönülünce yenilenir; boşuna sorgu atılmaz.
 */
export function Canli({ surekli }: { surekli: boolean }) {
  const yol = useRouter();
  useEffect(() => {
    let son = Date.now();
    const donus = () => {
      if (document.visibilityState !== "visible" || Date.now() - son < 45_000) return;
      son = Date.now();
      yol.refresh();
    };
    document.addEventListener("visibilitychange", donus);
    return () => document.removeEventListener("visibilitychange", donus);
  }, [yol]);

  useEffect(() => {
    if (!surekli) return;
    let kalan = 100;
    const z = setInterval(() => {
      if (kalan-- <= 0) clearInterval(z);
      else if (document.visibilityState === "visible") yol.refresh();
    }, 6000);
    return () => clearInterval(z);
  }, [surekli, yol]);

  return null;
}
