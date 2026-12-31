import type { Video } from "./db/sema";

/** Sayfada görünen videolardan kapağı ya da kareleri eksik olanlar; bir seferde en çok üçü. */
export function eksikKareler(videolar: Pick<Video, "id" | "durum" | "dosyaUrl" | "kapakUrl" | "karelerUrl">[]): { id: string; url: string }[] {
  const eksik = new Map<string, { id: string; url: string }>();
  for (const v of videolar) {
    if (v.durum === "hazir" && v.dosyaUrl && (!v.kapakUrl || !v.karelerUrl)) eksik.set(v.id, { id: v.id, url: v.dosyaUrl });
  }
  return [...eksik.values()].slice(0, 3);
}
