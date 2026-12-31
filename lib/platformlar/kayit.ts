import { facebookYayin } from "./facebook";
import { instagramYayin } from "./instagram";
import type { BaglantiModulu, YayinModulu } from "./ortak";
import { tiktokBaglanti, tiktokYayin } from "./tiktok";
import type { Platform } from "./tipler";
import { youtubeBaglanti, youtubeYayin } from "./youtube";

/** Yeni bir platform eklemek için yazılacak tek yer burasıdır. */
export const YAYIN: Record<Platform, YayinModulu> = {
  youtube: youtubeYayin,
  tiktok: tiktokYayin,
  instagram: instagramYayin,
  facebook: facebookYayin,
};

/** Tarayıcıda izin ekranıyla bağlanan platformlar. */
export const BAGLANTI: Partial<Record<Platform, BaglantiModulu>> = {
  youtube: youtubeBaglanti,
  tiktok: tiktokBaglanti,
};
