"use server";

import { ayarYaz } from "@/lib/ayarlar";
import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { IsKurali } from "@/lib/hata";
import { markaEkle, markaGetir, markaGuncelle } from "@/lib/markalar";
import { markaSil, onayaDonen, onayKuraliniDegistir } from "@/lib/onay-kurali";
import { YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "@/lib/platformlar/secenekler";
import { yayinlananlariTemizle } from "@/lib/videolar";
import { DEPO_BOYUTLARI, SAAT_DILIMLERI, TEMIZLIK_GUNLERI } from "./secenekler";

export async function markayiEkle(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const m = await markaEkle({ ad: alan(form, "ad") });
    return { mesaj: `${m.ad} eklendi.`, git: `/ayarlar/markalar/${m.id}` };
  });
}

const parcala = (metin: string): string[] =>
  metin
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

export async function rehberiKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await markaGuncelle(alan(form, "id"), {
      ad: alan(form, "ad"),
      renk: alan(form, "renk"),
      rehber: {
        tanitim: alan(form, "tanitim"),
        hedefKitle: alan(form, "hedefKitle"),
        ton: alan(form, "ton"),
        dil: alan(form, "dil"),
        sabitEtiketler: parcala(alan(form, "sabitEtiketler")).map((e) => e.replace(/^#+/, "")),
        yasakliKelimeler: parcala(alan(form, "yasakliKelimeler")),
        kurallar: alan(form, "kurallar"),
      },
    });
    return "Kaydedildi.";
  });
}

export async function onayKuraliniKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const secim = alan(form, "onay");
    if (secim !== "evet" && secim !== "hayir") throw new IsKurali("Bir seçenek işaretle.");
    const donen = await onayKuraliniDegistir(alan(form, "id"), secim === "evet");
    return secim === "evet" ? `Bundan sonra her paylaşım onayını bekler.${onayaDonen(donen)}` : "Bundan sonra bu markanın paylaşımları onay beklemez.";
  });
}

export async function varsayilanlariKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const m = await markaGetir(alan(form, "id"));
    if (!m) throw new IsKurali("Marka bulunamadı.");
    const gizlilik = alan(form, "gizlilik");
    const kategori = alan(form, "kategori");
    if (!YOUTUBE_GIZLILIKLERI[gizlilik] || !YOUTUBE_KATEGORILERI[kategori]) throw new IsKurali("Listeden bir seçenek seç.");
    const yapayZeka = form.has("yapayZeka");
    const v = m.varsayilan;
    await markaGuncelle(m.id, {
      varsayilan: {
        youtube: { ...v.youtube, gizlilik, kategori, cocukIcin: form.has("cocukIcin"), yapayZeka },
        tiktok: { ...v.tiktok, yapayZeka },
        instagram: { ...v.instagram, akistaGoster: form.has("akistaGoster"), yapayZeka },
        facebook: { ...v.facebook, yapayZeka },
      },
    });
    return "Varsayılanlar kaydedildi.";
  });
}

export async function markayiSil(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const donen = await markaSil(alan(form, "id"));
    return { mesaj: `Marka silindi.${onayaDonen(donen)}`, git: "/ayarlar" };
  });
}

export async function depoyuKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const [gun, sinir] = [alan(form, "gun"), alan(form, "sinir")];
    if (!(gun in TEMIZLIK_GUNLERI) || !(sinir in DEPO_BOYUTLARI)) throw new IsKurali("Listeden bir seçenek seç.");
    await ayarYaz("temizlikGunu", gun === "hic" ? null : Number(gun));
    await ayarYaz("depoSiniriGb", Number(sinir));
    return "Kaydedildi.";
  });
}

export async function simdiTemizle(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    void form;
    const adet = await yayinlananlariTemizle(0);
    return adet ? `${adet} videonun dosyası silindi.` : "Silinecek dosya yok; bekleyen işi olan videolara dokunulmaz.";
  });
}

export async function paneliKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const girilen = alan(form, "adres").trim();
    let u: URL;
    try {
      u = new URL(/^https?:\/\//i.test(girilen) ? girilen : `https://${girilen}`);
    } catch {
      throw new IsKurali("Panelin adresini https://panel.example.com biçiminde yaz.");
    }
    const yerel = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if ((u.protocol !== "https:" && !yerel) || (!yerel && !u.hostname.includes("."))) throw new IsKurali("Panelin adresi https:// ile başlamalı.");
    const dilim = alan(form, "dilim");
    if (!SAAT_DILIMLERI.includes(dilim)) throw new IsKurali("Listeden bir saat dilimi seç.");
    await ayarYaz("panelAdresi", u.origin);
    await ayarYaz("saatDilimi", dilim);
    return "Kaydedildi.";
  });
}

export async function sahibiKaydet(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    const eposta = alan(form, "eposta").trim();
    if (eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) throw new IsKurali("E-posta adresini kontrol et.");
    await ayarYaz("sahipAdi", alan(form, "ad").trim().slice(0, 100));
    await ayarYaz("sahipEposta", eposta.slice(0, 200));
    return "Kaydedildi.";
  });
}
