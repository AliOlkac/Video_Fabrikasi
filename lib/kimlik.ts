import { randomInt } from "node:crypto";

const HARFLER = "23456789abcdefghjkmnpqrstuvwxyz";

export type KimlikOneki = "mrk" | "hes" | "vid" | "pay" | "hdf" | "jtn" | "ist";

/** Kısa, okunaklı, karışmayan kimlik: vid_k3j7m2x9qa4t */
export function yeniKimlik(onek: KimlikOneki): string {
  let govde = "";
  for (let i = 0; i < 12; i++) govde += HARFLER[randomInt(HARFLER.length)];
  return `${onek}_${govde}`;
}
