import Link from "next/link";
import type { ComponentProps } from "react";
import type { EklemeYolu } from "@/lib/ekleme-yolu";

/** Hesap ekleme bağlantısı: izin ekranına gidecekse tarayıcı sayfayı baştan açar. */
export function EkleBagi({ yol, ...p }: { yol: Pick<EklemeYolu, "href" | "disari"> } & Omit<ComponentProps<"a">, "href">) {
  return yol.disari ? <a href={yol.href} {...p} /> : <Link href={yol.href} {...p} />;
}
