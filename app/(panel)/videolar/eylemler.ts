"use server";

import { EN_BUYUK_KAPAK } from "@/lib/depo";
import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { IsKurali } from "@/lib/hata";
import { depoyuKontrolEt, kapakYaz, karelerYaz, videoGetir, videoGuncelle, videoSil, yuklemedenVazgec, yuklemeYeriAc, yuklemeyiTamamla } from "@/lib/videolar";

const YONETICI = { kim: "yonetici" } as const;

export type AcilanYer = { id: string; yol: string; tur: string };

export async function yuklemeyiBaslat(y: { ad: string; tur: string; boyut: number; markaId?: string }): Promise<EylemSonucu<AcilanYer>> {
  return eylem(
    async () => {
      const boyut = Math.round(Number(y.boyut));
      if (!(boyut > 0)) throw new IsKurali("Dosya boş.");
      const v = await yuklemeYeriAc({ ad: String(y.ad), tur: String(y.tur), boyut, markaId: y.markaId ? String(y.markaId) : null, kaynak: "panel" }, 180);
      return { veri: { id: v.id, yol: v.dosyaYolu, tur: v.tur } };
    },
    { tazele: false },
  );
}

/** Dosya depoya ulaştı mı diye bakar, videoyu kullanıma açar. */
export async function yuklemeyiBitir(id: string): Promise<EylemSonucu> {
  return eylem(async () => {
    const v = await yuklemeyiTamamla(String(id), YONETICI);
    if (v.durum === "hata") throw new IsKurali(v.hata ?? "Video kullanılamıyor.");
    if (v.durum === "yukleniyor") throw new IsKurali("Dosya depoya ulaşmadı. Yeniden yükle.");
  });
}

/** Dosya depoya gidemedi: yarım kaydı kaldırır ve sorunun depoda mı bağlantıda mı olduğuna bakar. */
export async function yuklemeyiBirak(id: string): Promise<EylemSonucu> {
  return eylem(async () => {
    await yuklemedenVazgec(String(id));
    throw new IsKurali((await depoyuKontrolEt()) ?? "Bağlantı koptu. Dosyayı yeniden seçip dene.");
  });
}

export async function kapakKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const kapak = form.get("kapak");
    if (!(kapak instanceof File) || kapak.size === 0) throw new IsKurali("Bir resim seç.");
    if (kapak.size > EN_BUYUK_KAPAK) throw new IsKurali("Resim çok büyük.");
    await kapakYaz(alan(form, "id"), Buffer.from(await kapak.arrayBuffer()), kapak.type, { secildi: true });
    return "Kapak değişti.";
  });
}

/** Tarayıcının videodan çıkardığı kapak ile kareler. Önceden seçilmiş kapağın üstüne yazılmaz. */
export async function kareleriKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const v = await videoGetir(alan(form, "id"));
    if (!v) throw new IsKurali("Video bulunamadı.");
    const oku = async (ad: string) => {
      const d = form.get(ad);
      return d instanceof File && d.size > 0 && d.size <= EN_BUYUK_KAPAK ? Buffer.from(await d.arrayBuffer()) : null;
    };
    const [kapak, kareler] = [await oku("kapak"), await oku("kareler")];
    if (kapak && !v.kapakUrl) await kapakYaz(v.id, kapak, "image/jpeg", { secildi: false });
    if (kareler && !v.karelerUrl) await karelerYaz(v.id, kareler, "image/jpeg");
  });
}

export async function videoyuKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await videoGuncelle(alan(form, "id"), { ad: alan(form, "ad"), notlar: alan(form, "notlar"), markaId: alan(form, "marka") || null });
    return "Kaydedildi.";
  });
}

export async function videoyuSil(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await videoSil(alan(form, "id"), YONETICI);
    return { mesaj: "Video silindi.", git: "/videolar" };
  });
}
