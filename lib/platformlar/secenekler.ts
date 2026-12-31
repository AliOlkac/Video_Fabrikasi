/** Platformların seçim listeleri. Tarayıcıda da kullanılır; gizli bir şey içermez. */

export const YOUTUBE_KATEGORILERI: Record<string, string> = {
  "22": "Kişiler ve bloglar",
  "24": "Eğlence",
  "27": "Eğitim",
  "28": "Bilim ve teknoloji",
  "1": "Film ve animasyon",
  "10": "Müzik",
  "15": "Evcil hayvanlar",
  "17": "Spor",
  "19": "Seyahat",
  "20": "Oyun",
  "23": "Komedi",
  "25": "Haber ve siyaset",
  "26": "Nasıl yapılır ve stil",
};

export const YOUTUBE_GIZLILIKLERI: Record<string, string> = {
  public: "Herkese açık",
  unlisted: "Liste dışı (bağlantısı olan görür)",
  private: "Gizli (yalnızca sen)",
};

export const TIKTOK_GIZLILIKLERI: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Herkese açık",
  MUTUAL_FOLLOW_FRIENDS: "Arkadaşlar",
  FOLLOWER_OF_CREATOR: "Takipçiler",
  SELF_ONLY: "Yalnızca ben",
};
