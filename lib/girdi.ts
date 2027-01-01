import { z } from "zod";

/** Paneldeki formların ve Claude'un araçlarının ortak girdi şemaları */

export const hedefAyarlari = z.object({
  gizlilik: z
    .string()
    .max(40)
    .optional()
    .describe("YouTube: public (herkese açık), unlisted (liste dışı) ya da private (gizli). TikTok doğrudan yayında: PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR ya da SELF_ONLY."),
  kategori: z.string().max(4).optional().describe("YouTube kategori numarası. Sık kullanılanlar: 24 eğlence, 27 eğitim, 28 bilim ve teknoloji, 10 müzik, 17 spor, 1 film ve animasyon, 22 kişiler."),
  cocukIcin: z.boolean().optional().describe("YouTube: video çocuklar için mi hazırlandı? Yasal beyandır, emin değilsen kullanıcıya sor."),
  mod: z.enum(["taslak", "dogrudan"]).optional().describe("TikTok: taslak, videoyu uygulamadaki gelen kutusuna bırakır."),
  yorum: z.boolean().optional().describe("TikTok: yoruma açık"),
  duet: z.boolean().optional().describe("TikTok: düete açık"),
  dikis: z.boolean().optional().describe("TikTok: dikişe açık"),
  markaIcerigi: z.boolean().optional().describe("TikTok: başka bir markanın ücretli tanıtımı"),
  kendiMarkam: z.boolean().optional().describe("TikTok: kendi işinin tanıtımı"),
  akistaGoster: z.boolean().optional().describe("Instagram: Reels profil akışında da görünsün"),
  yapayZeka: z.boolean().optional().describe("Gerçekmiş gibi görünen yapay zekâ görüntüsü ya da sesi var"),
  dil: z.string().max(12).optional().describe("YouTube: metnin ve konuşmanın dili, örneğin tr"),
});

export const paylasimFormu = z.object({
  id: z.string().max(40).optional(),
  surum: z.number().int().optional(),
  videoId: z.string().max(40),
  /** Panelin saat diliminde yerel saat; boşsa onaylanınca hemen */
  zaman: z.string().max(40),
  hedefler: z
    .array(
      z.object({
        hesapId: z.string().max(40),
        baslik: z.string().max(1000),
        aciklama: z.string().max(20_000),
        etiketler: z.array(z.string().max(200)).max(200),
        ayarlar: hedefAyarlari,
      }),
    )
    .max(60),
  tekrarIzni: z.boolean(),
  /** Bu paylaşım, dosyası yüzünden yayınlanamayan şu hedefin yerine hazırlanıyor; kaydedilince o kapanır. */
  yerine: z.string().max(40).optional(),
});

export type PaylasimFormuVerisi = z.infer<typeof paylasimFormu>;
