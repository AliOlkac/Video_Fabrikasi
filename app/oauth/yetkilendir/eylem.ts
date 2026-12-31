"use server";

import { redirect } from "next/navigation";
import { alan, type EylemSonucu } from "@/lib/eylem";
import { gosterilecekHata, IsKurali } from "@/lib/hata";
import { izinVer, izinVerme, talebiAc } from "@/lib/mcp/yetki";
import { yoneticiGerekli } from "@/lib/yonetici";

/** Yöneticinin izin ekranındaki kararı. Her iki durumda da Claude'a geri dönülür. */
export async function karariBildir(form: FormData): Promise<EylemSonucu> {
  await yoneticiGerekli();
  let adres: string;
  try {
    const talep = talebiAc(alan(form, "talep"));
    if (!talep) throw new IsKurali("Bu isteğin süresi doldu. Claude'da yeniden Bağlan de.");
    adres = alan(form, "karar") === "izin" ? await izinVer(talep) : izinVerme(talep);
  } catch (hata) {
    return { tamam: false, ...gosterilecekHata(hata), sira: Date.now() };
  }
  redirect(adres);
}
