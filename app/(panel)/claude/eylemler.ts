"use server";

import { alan, eylem, type EylemSonucu } from "@/lib/eylem";
import { anahtarUret, baglantiyiKes } from "@/lib/mcp/jetonlar";

export async function baglantiyiKapat(form: FormData): Promise<EylemSonucu> {
  return eylem(async () => {
    await baglantiyiKes(alan(form, "id"));
    return "Bağlantı kesildi.";
  });
}

export async function yeniAnahtar(form: FormData): Promise<EylemSonucu<{ anahtar: string }>> {
  return eylem(async () => {
    const { anahtar } = await anahtarUret(alan(form, "ad"));
    return { veri: { anahtar } };
  });
}
