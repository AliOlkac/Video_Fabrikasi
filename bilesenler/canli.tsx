"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const DONUNCE_MS = 45_000;
const BAKARKEN_MS = 3 * 60_000;
const ILGI_MS = 5 * 60_000;

/**
 * Ekranı taze tutar. Yayın sürerken birkaç saniyede bir yenilenir. Diğer zamanlarda
 * sayfaya dönülünce, bir de başındayken üç dakikada bir; açık unutulan sekme
 * veritabanını boşuna uyandırmaz.
 */
export function Canli({ surekli }: { surekli: boolean }) {
  const yol = useRouter();
  useEffect(() => {
    let son = Date.now();
    let ilgi = Date.now();
    const yenile = (enAz: number) => {
      if (document.visibilityState !== "visible" || Date.now() - son < enAz) return;
      son = Date.now();
      yol.refresh();
    };
    const donus = () => yenile(DONUNCE_MS);
    const ilgilen = () => {
      ilgi = Date.now();
    };
    const z = setInterval(() => Date.now() - ilgi < ILGI_MS && yenile(BAKARKEN_MS), 30_000);
    document.addEventListener("visibilitychange", donus);
    window.addEventListener("focus", donus);
    window.addEventListener("pointermove", ilgilen, { passive: true });
    window.addEventListener("keydown", ilgilen, { passive: true });
    window.addEventListener("scroll", ilgilen, { passive: true });
    return () => {
      clearInterval(z);
      document.removeEventListener("visibilitychange", donus);
      window.removeEventListener("focus", donus);
      window.removeEventListener("pointermove", ilgilen);
      window.removeEventListener("keydown", ilgilen);
      window.removeEventListener("scroll", ilgilen);
    };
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
