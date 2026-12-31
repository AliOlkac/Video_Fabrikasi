import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OTURUM_CEREZI, oturumGecerliMi } from "./guvenlik/oturum";

export async function yoneticiMi(): Promise<boolean> {
  const cerez = (await cookies()).get(OTURUM_CEREZI)?.value;
  // Bundan sonrası (oturum süresi, veritabanı) her istekte yeniden hesaplanır, önceden hazırlanmaz.
  await io();
  return oturumGecerliMi(cerez);
}

/** Her panel sayfasının ve her sunucu işleminin ilk satırı. */
export async function yoneticiGerekli(): Promise<void> {
  if (!(await yoneticiMi())) redirect("/giris");
}
