import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DugmeBag } from "@/bilesenler/dugme";
import { FormDuzeni } from "@/bilesenler/form-duzeni";
import { BosDurum, SayfaBasligi, Uyari } from "@/bilesenler/parcalar";
import { formBilgisi } from "@/lib/paylasim-formu";
import { paylasimGetir } from "@/lib/paylasimlar";
import { yoneticiGerekli } from "@/lib/yonetici";

export const metadata: Metadata = { title: "Paylaşımı düzenle" };

export default async function PaylasimDuzenle({ params }: { params: Promise<{ id: string }> }) {
  await yoneticiGerekli();
  const { id } = await params;
  const p = await paylasimGetir(id);
  if (!p) notFound();
  const geri = { href: `/paylasimlar/${id}`, ad: "Paylaşıma dön" };
  const suren = p.hedefler.some((h) => h.durum === "yayinlaniyor");
  const acik = p.hedefler.some((h) => h.durum === "bekliyor" || h.durum === "hata");
  if (p.durum === "iptal" || suren || !acik) {
    return (
      <>
        <SayfaBasligi geri={geri} baslik={p.ad} />
        <BosDurum baslik={suren ? "Şu anda yayınlanıyor" : "Bu paylaşım artık değiştirilemez"} eylem={<DugmeBag href={geri.href}>Paylaşıma dön</DugmeBag>}>
          {suren
            ? "Yükleme bitince kalan hesapların metnini değiştirebilirsin."
            : p.durum === "iptal"
              ? "İptal edilmiş. Aynı videoyla yeni bir paylaşım hazırlayabilirsin."
              : "Bütün hesaplarda yayınlanmış. Metni platformun kendi uygulamasından düzenleyebilirsin."}
        </BosDurum>
      </>
    );
  }
  return (
    <>
      <SayfaBasligi geri={geri} baslik={p.ad} alt="Metinleri, hesapları ve saati buradan değiştir." />
      {p.durum === "duzeltme" && p.yoneticiNotu && (
        <div className="mb-7">
          <Uyari baslik="Claude'a düzeltme notu göndermiştin">{p.yoneticiNotu}</Uyari>
        </div>
      )}
      <FormDuzeni bilgi={await formBilgisi({ video: p.video, paylasim: p })} />
    </>
  );
}
