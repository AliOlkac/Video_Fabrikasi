import { createHmac } from "node:crypto";
import { panelSifresi } from "../ortam";
import { anahtarTuret, esitMi, ozet, rastgele } from "./sifreleme";

/**
 * Yönetici oturumu. Çerez imzalıdır; imza hem GIZLI_ANAHTAR'a hem panel
 * şifresine bağlıdır. Şifre değişince bütün açık oturumlar kendiliğinden kapanır.
 */

export const OTURUM_CEREZI = "vf_oturum";
const SURE_SN = 60 * 60 * 24 * 90;

function imza(govde: string): string {
  const sifre = panelSifresi();
  if (!sifre) throw new Error("PANEL_SIFRESI tanımlı değil.");
  return createHmac("sha256", anahtarTuret("oturum", ozet(sifre)))
    .update(govde)
    .digest("base64url");
}

export function oturumUret(simdi = Date.now()): { deger: string; sureSn: number } {
  const govde = `${Math.floor(simdi / 1000) + SURE_SN}.${rastgele(12)}`;
  return { deger: `${govde}.${imza(govde)}`, sureSn: SURE_SN };
}

export function oturumGecerliMi(cerez: string | undefined | null, simdi = Date.now()): boolean {
  if (!cerez) return false;
  const parcalar = cerez.split(".");
  if (parcalar.length !== 3) return false;
  const [bitis, tuz, gelen] = parcalar as [string, string, string];
  if (!/^\d{10}$/.test(bitis) || Number(bitis) * 1000 <= simdi) return false;
  try {
    return esitMi(gelen, imza(`${bitis}.${tuz}`));
  } catch {
    return false;
  }
}

export function sifreDogruMu(girilen: string): boolean {
  const sifre = panelSifresi();
  return Boolean(sifre) && esitMi(girilen, sifre!);
}
