import { NextResponse, type NextRequest } from "next/server";
import { OTURUM_CEREZI, oturumGecerliMi } from "@/lib/guvenlik/oturum";

/**
 * Giriş yapmamış ziyaretçiyi giriş sayfasına götürür. Bu ilk kapıdır; asıl
 * denetim her sayfada ve her işlemde ayrıca yapılır (`lib/yonetici.ts`).
 */
export function proxy(istek: NextRequest) {
  if (oturumGecerliMi(istek.cookies.get(OTURUM_CEREZI)?.value)) return NextResponse.next();
  // Sunucu işlemleri kendi denetimini yapar ve giriş sayfasına kendisi yönlendirir.
  if (istek.headers.has("next-action")) return NextResponse.next();
  const { pathname, search } = istek.nextUrl;
  const giris = new URL("/giris", istek.url);
  if (pathname !== "/") giris.searchParams.set("sonra", pathname + search);
  return NextResponse.redirect(giris);
}

export const config = {
  // Dışarıda kalanlar: dosyalar, herkese açık sayfalar, Claude'un ve platformların kapıları.
  matcher: ["/((?!_next/|\\.well-known/|api/|mcp$|oauth/token$|oauth/kayit$|giris$|gizlilik$|kosullar$|veri-silme$|.*\\.(?:txt|ico|png|svg|webmanifest)$).*)"],
};
