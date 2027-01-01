import type { Metadata } from "next";
import { DugmeBag } from "@/bilesenler/dugme";
import { BosDurum } from "@/bilesenler/parcalar";

export const metadata: Metadata = { title: "Sayfa bulunamadı" };

/** Panelin hiçbir sayfasına uymayan adres. Panel içindeki kayıp kayıtlar `(panel)/not-found.tsx` ile görünür. */
export default function Bulunamadi() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-[640px] content-center px-5 py-10">
      <BosDurum baslik="Böyle bir sayfa yok" eylem={<DugmeBag href="/">Masaya dön</DugmeBag>}>
        Adres eksik kopyalanmış ya da yanlış yazılmış olabilir.
      </BosDurum>
    </main>
  );
}
