"use client";

import { useState } from "react";

export type SecilecekMarka = { id: string; ad: string; onayGerekli: boolean };

/** Var olan markalardan seçtirir; "yeni" seçilirse adını da sorar. */
export function MarkaSecimi(p: { id: string; markalar: SecilecekMarka[]; varsayilan: string; oneri?: string; ek?: string; etiket?: string }) {
  const [deger, setDeger] = useState(p.varsayilan);
  const ek = p.ek ? `:${p.ek}` : "";
  return (
    <>
      <select id={p.id} name={`marka${ek}`} value={deger} onChange={(e) => setDeger(e.target.value)} aria-label={p.etiket} className="alan">
        {p.markalar.map((m) => (
          <option key={m.id} value={m.id}>
            {m.ad}
            {m.onayGerekli ? "" : " (onaysız yayınlar)"}
          </option>
        ))}
        <option value="yeni">Yeni marka oluştur</option>
        <option value="">Markasız</option>
      </select>
      {deger === "yeni" && <input name={`markaAdi${ek}`} required maxLength={60} defaultValue={p.oneri} placeholder="Yeni markanın adı" aria-label="Yeni markanın adı" className="alan mt-2.5" />}
    </>
  );
}
