"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { guvenliYol, istekAdresi, panelAdresi } from "@/lib/adres";
import { alan, type EylemSonucu } from "@/lib/eylem";
import { izinVarMi, sayaciSil } from "@/lib/guvenlik/sayac";
import { OTURUM_CEREZI, oturumUret, sifreDogruMu } from "@/lib/guvenlik/oturum";
import { ozet } from "@/lib/guvenlik/sifreleme";
import { gosterilecekHata, IsKurali } from "@/lib/hata";

const SURE_SN = 15 * 60;

export async function girisYap(form: FormData): Promise<EylemSonucu> {
  try {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "bilinmiyor";
    const anahtar = `giris:${ozet(ip)}`;
    if (!(await izinVarMi(anahtar, 10, SURE_SN)) || !(await izinVarMi("giris:hepsi", 300, SURE_SN))) {
      throw new IsKurali("Çok fazla deneme yapıldı. 15 dakika sonra yeniden dene.");
    }
    if (!sifreDogruMu(alan(form, "sifre"))) throw new IsKurali("Şifre yanlış. Vercel'de PANEL_SIFRESI alanına yazdığın şifreyi gir.");
    await sayaciSil(anahtar);
    const { deger, sureSn } = oturumUret();
    (await cookies()).set(OTURUM_CEREZI, deger, {
      httpOnly: true,
      secure: (await istekAdresi()).startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: sureSn,
    });
    await panelAdresi();
  } catch (hata) {
    return { tamam: false, ...gosterilecekHata(hata), sira: Date.now() };
  }
  redirect(guvenliYol(alan(form, "sonra")));
}

export async function cikisYap(): Promise<void> {
  (await cookies()).delete(OTURUM_CEREZI);
}
