import { useEffect } from "react";

/** Kaydedilmemiş yazı varken sekme kapatılırsa tarayıcı önce sorar. Panel içinde gezinince yazılanlar zaten durur. */
export function useKapanmaUyarisi(acik: boolean) {
  useEffect(() => {
    if (!acik) return;
    const uyar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", uyar);
    return () => window.removeEventListener("beforeunload", uyar);
  }, [acik]);
}
