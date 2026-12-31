"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { kareleriKaydet } from "@/app/(panel)/videolar/eylemler";
import { kareleriAl } from "./kare";

export async function kareleriGonder(videoId: string, k: { kapak: Blob; kareler: Blob }): Promise<boolean> {
  const form = new FormData();
  form.set("id", videoId);
  form.set("kapak", new File([k.kapak], "kapak.jpg", { type: "image/jpeg" }));
  form.set("kareler", new File([k.kareler], "kareler.jpg", { type: "image/jpeg" }));
  // Kapaksız video da kullanılabilir; burada takılan bir şey yüklemeyi bozmaz.
  return kareleriKaydet(form).then(
    (s) => s.tamam,
    () => false,
  );
}

const denendi = (id: string) => {
  const anahtar = `vf-kare-${id}`;
  try {
    if (sessionStorage.getItem(anahtar)) return true;
    sessionStorage.setItem(anahtar, "1");
  } catch {
    // Depolama kapalıysa yalnızca bu sayfada denenmiş olur.
  }
  return false;
};

/**
 * Claude'un adresten eklediği videonun kapağı yoktur, çünkü kare almak tarayıcı
 * ister. Yönetici sayfayı açınca eksik kapaklar arkada, sessizce tamamlanır.
 */
export function KareTamamla({ videolar }: { videolar: { id: string; url: string }[] }) {
  const yol = useRouter();
  const imza = videolar.map((v) => `${v.id} ${v.url}`).join("\n");
  useEffect(() => {
    let birakildi = false;
    void (async () => {
      let degisti = false;
      for (const satir of imza ? imza.split("\n") : []) {
        const [id, url] = satir.split(" ") as [string, string];
        if (birakildi || denendi(id)) continue;
        const kareler = await kareleriAl(url);
        if (kareler && (await kareleriGonder(id, kareler))) degisti = true;
      }
      if (degisti) yol.refresh();
    })();
    return () => {
      birakildi = true;
    };
  }, [imza, yol]);
  return null;
}
