import type { NextRequest } from "next/server";

/**
 * TikTok, adresin sahibini `/tiktok<kod>.txt` dosyasıyla doğrular; dosyanın
 * içinde aynı kod yazar. Bu yüzden kimseye dosya yükletmeden yanıtlanabilir
 * (`next.config.ts` içindeki yönlendirme buraya getirir).
 */
export function GET(istek: NextRequest) {
  // Yönlendirmeden sonra adres satırı eski hâliyle görünebilir; kod o zaman dosya adından okunur.
  const { pathname, searchParams } = istek.nextUrl;
  const kod = searchParams.get("kod") ?? /^\/tiktok([A-Za-z0-9]+)\.txt$/.exec(pathname)?.[1] ?? "";
  if (!/^[A-Za-z0-9]{8,80}$/.test(kod)) return new Response("Bulunamadı", { status: 404 });
  return new Response(`tiktok-developers-site-verification=${kod}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
