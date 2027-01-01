import { NextResponse, type NextRequest } from "next/server";
import { panelAdresi } from "@/lib/adres";
import { gosterilecekHata } from "@/lib/hata";
import { baglamayiBaslat } from "@/lib/hesaplar";
import { markaGetir } from "@/lib/markalar";
import { BAGLANTI } from "@/lib/platformlar/kayit";
import { platformMu } from "@/lib/platformlar/tipler";
import { uygulamaDurumlari } from "@/lib/uygulamalar";
import { yoneticiMi } from "@/lib/yonetici";

/** Google ya da TikTok'un izin ekranına götürür. Dönüş adresi `/baglan/<platform>/donus`. */
export async function GET(istek: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const git = (yol: string) => NextResponse.redirect(new URL(yol, istek.url));
  const { platform } = await params;
  if (!(await yoneticiMi())) return git(`/giris?sonra=${encodeURIComponent(`/baglan/${platform}`)}`);
  if (!platformMu(platform)) return git("/hesaplar");
  // Instagram ve Facebook izin ekranıyla değil Meta jetonuyla eklenir.
  if (!BAGLANTI[platform]) return git("/hesaplar/sec");
  try {
    if (!(await uygulamaDurumlari())[platform as "youtube" | "tiktok"].kurulu) return git(`/kurulum/${platform}`);
    const marka = istek.nextUrl.searchParams.get("marka");
    const markaId = marka ? ((await markaGetir(marka))?.id ?? null) : null;
    return NextResponse.redirect(await baglamayiBaslat(platform, `${await panelAdresi()}/baglan/${platform}/donus`, markaId));
  } catch (hata) {
    gosterilecekHata(hata);
    return git(`/baglan/${platform}/donus?error=panel`);
  }
}
