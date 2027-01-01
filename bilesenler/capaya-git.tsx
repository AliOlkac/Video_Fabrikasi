"use client";

import { useEffect } from "react";

/**
 * Adresin sonundaki #bölüm'e gider ve orayı belirtir. Panel içinden gelinen sayfada
 * içerik sonradan geldiği için tarayıcı bunu kendiliğinden yapamaz. Bu bileşen
 * bölümlerle aynı anda çizilen yere konur.
 */
export function CapayaGit() {
  useEffect(() => {
    let onceki: HTMLElement | null = null;
    const git = () => {
      onceki?.removeAttribute("data-hedef");
      onceki = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
      if (!onceki) return;
      onceki.setAttribute("data-hedef", "");
      onceki.scrollIntoView({ block: "start" });
    };
    git();
    window.addEventListener("hashchange", git);
    return () => {
      window.removeEventListener("hashchange", git);
      onceki?.removeAttribute("data-hedef");
    };
  }, []);
  return null;
}
