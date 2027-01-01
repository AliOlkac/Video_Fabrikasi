import { bigint, bigserial, boolean, index, integer, jsonb, pgTable, real, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { MarkaRehberi, MarkaVarsayilanlari } from "../marka-tipleri";
import type { HedefAyarlari, Platform, UygulamaPlatformu } from "../platformlar/tipler";

/**
 * Tablolar `gocler.ts` içindeki SQL ile kurulur. Buradaki tanım aynı yapının
 * TypeScript karşılığıdır; ikisinin aynı kaldığını `testler/sema.test.ts` denetler.
 */

const zamanDamgasi = (ad: string) => timestamp(ad, { withTimezone: true, mode: "date" });

export const ayarlar = pgTable("ayarlar", {
  anahtar: text("anahtar").primaryKey(),
  deger: jsonb("deger").notNull(),
  guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
});

/** Google, TikTok ve Meta'da açılan geliştirici uygulamalarının bilgileri. */
export const uygulamalar = pgTable("uygulamalar", {
  platform: text("platform").$type<UygulamaPlatformu>().primaryKey(),
  istemciKimligi: text("istemci_kimligi").notNull(),
  istemciSirri: text("istemci_sirri").notNull(),
  secenekler: jsonb("secenekler").$type<Record<string, unknown>>().notNull().default({}),
  guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
});

export const markalar = pgTable("markalar", {
  id: text("id").primaryKey(),
  ad: text("ad").notNull(),
  renk: text("renk").notNull(),
  sira: integer("sira").notNull().default(0),
  onayGerekli: boolean("onay_gerekli").notNull().default(true),
  rehber: jsonb("rehber").$type<MarkaRehberi>().notNull().default({}),
  varsayilan: jsonb("varsayilan").$type<MarkaVarsayilanlari>().notNull().default({}),
  olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
  guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
});

export type HesapDurumu = "bagli" | "yeniden_bagla" | "kapali";

export const hesaplar = pgTable(
  "hesaplar",
  {
    id: text("id").primaryKey(),
    platform: text("platform").$type<Platform>().notNull(),
    hariciKimlik: text("harici_kimlik").notNull(),
    ad: text("ad").notNull(),
    kullaniciAdi: text("kullanici_adi"),
    resimUrl: text("resim_url"),
    markaId: text("marka_id").references(() => markalar.id, { onDelete: "set null" }),
    /**
     * "api": panel hesaba kendisi yükler. "elle": hesap yalnızca adıyla eklidir;
     * saati gelince video ve metin yöneticinin önüne konur, paylaşımı o yapar.
     */
    baglantiTuru: text("baglanti_turu").$type<"api" | "elle">().notNull().default("api"),
    erisim: text("erisim"),
    erisimBitis: zamanDamgasi("erisim_bitis"),
    yenileme: text("yenileme"),
    yenilemeBitis: zamanDamgasi("yenileme_bitis"),
    kapsamlar: text("kapsamlar").array().notNull().default([]),
    bilgi: jsonb("bilgi").$type<Record<string, unknown>>().notNull().default({}),
    durum: text("durum").$type<HesapDurumu>().notNull().default("bagli"),
    durumNotu: text("durum_notu"),
    sonKontrol: zamanDamgasi("son_kontrol"),
    olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
    guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("hesaplar_platform_harici").on(t.platform, t.hariciKimlik)],
);

export type VideoDurumu = "yukleniyor" | "hazir" | "hata" | "temizlendi";

export const videolar = pgTable(
  "videolar",
  {
    id: text("id").primaryKey(),
    ad: text("ad").notNull(),
    notlar: text("notlar").notNull().default(""),
    dosyaUrl: text("dosya_url"),
    dosyaYolu: text("dosya_yolu"),
    boyut: bigint("boyut", { mode: "number" }),
    tur: text("tur"),
    sureSn: real("sure_sn"),
    genislik: integer("genislik"),
    yukseklik: integer("yukseklik"),
    kapakUrl: text("kapak_url"),
    kapakYolu: text("kapak_yolu"),
    kapakBoyut: integer("kapak_boyut"),
    /** Kapağı biri özellikle seçti; videodan kendiliğinden alınan kare değil. YouTube'a yalnızca bu gönderilir. */
    kapakSecildi: boolean("kapak_secildi").notNull().default(false),
    /** Videonun başından sonuna altı kare, tek resimde. Claude videoda ne olduğunu buradan görür. */
    karelerUrl: text("kareler_url"),
    karelerYolu: text("kareler_yolu"),
    karelerBoyut: integer("kareler_boyut"),
    markaId: text("marka_id").references(() => markalar.id, { onDelete: "set null" }),
    durum: text("durum").$type<VideoDurumu>().notNull(),
    hata: text("hata"),
    kaynak: text("kaynak").$type<"panel" | "claude">().notNull(),
    yuklemeBitis: zamanDamgasi("yukleme_bitis"),
    temizlendi: zamanDamgasi("temizlendi"),
    olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
    guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
  },
  (t) => [index("videolar_olusturuldu").on(t.olusturuldu)],
);

/** Yöneticinin karar aşaması. Yayının kendisi `hedefler` tablosunda izlenir. */
export type PaylasimDurumu = "taslak" | "onay_bekliyor" | "duzeltme" | "onaylandi" | "iptal";

export const paylasimlar = pgTable(
  "paylasimlar",
  {
    id: text("id").primaryKey(),
    videoId: text("video_id")
      .notNull()
      .references(() => videolar.id),
    markaId: text("marka_id").references(() => markalar.id, { onDelete: "set null" }),
    ad: text("ad").notNull(),
    durum: text("durum").$type<PaylasimDurumu>().notNull(),
    /** Boşsa onaylanır onaylanmaz yayınlanır. */
    zaman: zamanDamgasi("zaman"),
    /**
     * Metin, hesap, saat ya da karar değiştikçe artar. Yönetici yalnızca ekranda
     * gördüğü sürümü onaylayabilir; eski zamanlayıcılar da sayıyı görüp çekilir.
     */
    surum: integer("surum").notNull().default(1),
    /** Zamanlayıcısı kurulmuş son sürüm. `surum` ile aynı değilse süpürme turu yeniden kurar. */
    kurulanSurum: integer("kurulan_surum"),
    claudeNotu: text("claude_notu"),
    yoneticiNotu: text("yonetici_notu"),
    olusturan: text("olusturan").$type<"panel" | "claude">().notNull(),
    onaylandi: zamanDamgasi("onaylandi"),
    onaylayan: text("onaylayan").$type<"yonetici" | "marka_kurali">(),
    olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
    guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
  },
  (t) => [index("paylasimlar_durum_zaman").on(t.durum, t.zaman), index("paylasimlar_video").on(t.videoId)],
);

export type HedefDurumu =
  | "bekliyor"
  | "yayinlaniyor"
  | "yayinda"
  /** TikTok taslağı uygulamadaki gelen kutusuna düştü; yönetici orada bitirecek. */
  | "gelen_kutusunda"
  /** Elle eklenen hesap: video ve metin hazır, paylaşımı yönetici yapacak. */
  | "elle_bekliyor"
  | "hata"
  /** Platforma gönderildi ama sonuç öğrenilemedi. Kendiliğinden yeniden denenmez. */
  | "belirsiz"
  | "iptal";

export type Istatistik = {
  izlenme?: number;
  begeni?: number;
  yorum?: number;
  paylasma?: number;
  kaydetme?: number;
  /** Platformun bu sayıları verdiği an */
  alindi?: string;
};

export const hedefler = pgTable(
  "hedefler",
  {
    id: text("id").primaryKey(),
    paylasimId: text("paylasim_id")
      .notNull()
      .references(() => paylasimlar.id, { onDelete: "cascade" }),
    hesapId: text("hesap_id")
      .notNull()
      .references(() => hesaplar.id),
    platform: text("platform").$type<Platform>().notNull(),
    baslik: text("baslik").notNull().default(""),
    aciklama: text("aciklama").notNull().default(""),
    etiketler: text("etiketler").array().notNull().default([]),
    ayarlar: jsonb("ayarlar").$type<HedefAyarlari>().notNull().default({}),
    durum: text("durum").$type<HedefDurumu>().notNull().default("bekliyor"),
    asama: text("asama"),
    /** Yarım kalan yayının kaldığı yer. Aynı videonun iki kez gitmesini bu kayıt önler. */
    adim: jsonb("adim").$type<Record<string, unknown>>().notNull().default({}),
    deneme: integer("deneme").notNull().default(0),
    sonraki: zamanDamgasi("sonraki"),
    kilit: text("kilit"),
    kilitBitis: zamanDamgasi("kilit_bitis"),
    hariciKimlik: text("harici_kimlik"),
    baglanti: text("baglanti"),
    /** Video yayında ama yöneticinin bilmesi gereken bir şey var */
    uyari: text("uyari"),
    /** Yönetici uyarıyı okudu; Masa'da bir daha gösterilmez. */
    uyariGoruldu: boolean("uyari_goruldu").notNull().default(false),
    hataKodu: text("hata_kodu"),
    hata: text("hata"),
    /** Platformun kendi sözleri, genelde İngilizce; yalnızca "Teknik bilgi" altında gösterilir. */
    hataTeknik: text("hata_teknik"),
    basladi: zamanDamgasi("basladi"),
    bitti: zamanDamgasi("bitti"),
    istatistik: jsonb("istatistik").$type<Istatistik>(),
    istatistikZamani: zamanDamgasi("istatistik_zamani"),
    olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
    guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("hedefler_paylasim_hesap").on(t.paylasimId, t.hesapId), index("hedefler_durum_sonraki").on(t.durum, t.sonraki), index("hedefler_bitti").on(t.bitti)],
);

export const olaylar = pgTable(
  "olaylar",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    zaman: zamanDamgasi("zaman").notNull().defaultNow(),
    kim: text("kim").$type<"yonetici" | "claude" | "sistem">().notNull(),
    istemci: text("istemci"),
    tur: text("tur").notNull(),
    metin: text("metin").notNull(),
    paylasimId: text("paylasim_id"),
    videoId: text("video_id"),
    hesapId: text("hesap_id"),
  },
  (t) => [index("olaylar_zaman").on(t.zaman), index("olaylar_paylasim").on(t.paylasimId)],
);

/** Platformlara gidip dönen "hesap bağla" yolculukları. */
export const baglantiIstekleri = pgTable("baglanti_istekleri", {
  ozet: text("ozet").primaryKey(),
  platform: text("platform").$type<Platform>().notNull(),
  dogrulayici: text("dogrulayici").notNull(),
  yonlendirme: text("yonlendirme").notNull(),
  markaId: text("marka_id"),
  adaylar: text("adaylar"),
  bitis: zamanDamgasi("bitis").notNull(),
  kullanildi: zamanDamgasi("kullanildi"),
});

/** Panele MCP ile bağlanan uygulamalar (Claude, Claude Code...). */
export const mcpIstemciler = pgTable("mcp_istemciler", {
  id: text("id").primaryKey(),
  ad: text("ad").notNull(),
  yonlendirmeler: text("yonlendirmeler").array().notNull(),
  tur: text("tur").$type<"kayit" | "belge">().notNull(),
  olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
  guncellendi: zamanDamgasi("guncellendi").notNull().defaultNow(),
});

export const mcpKodlar = pgTable("mcp_kodlar", {
  ozet: text("ozet").primaryKey(),
  istemciId: text("istemci_id").notNull(),
  istemciAdi: text("istemci_adi").notNull(),
  yonlendirme: text("yonlendirme").notNull(),
  meydanOkuma: text("meydan_okuma").notNull(),
  kaynak: text("kaynak").notNull(),
  kapsam: text("kapsam").notNull(),
  bitis: zamanDamgasi("bitis").notNull(),
  kullanildi: zamanDamgasi("kullanildi"),
  jetonId: text("jeton_id"),
});

export const mcpJetonlar = pgTable(
  "mcp_jetonlar",
  {
    id: text("id").primaryKey(),
    /** "oauth": Claude'un kendi bağlantısı. "anahtar": panelden elle üretilen, süresiz anahtar. */
    tur: text("tur").$type<"oauth" | "anahtar">().notNull(),
    istemciId: text("istemci_id").notNull(),
    istemciAdi: text("istemci_adi").notNull(),
    erisimOzet: text("erisim_ozet").notNull(),
    erisimBitis: zamanDamgasi("erisim_bitis"),
    /** Yenilemeden sonra kısa süre daha geçer: o sırada yolda olan istek yarım kalmasın. */
    oncekiErisimOzet: text("onceki_erisim_ozet"),
    oncekiErisimBitis: zamanDamgasi("onceki_erisim_bitis"),
    yenilemeOzet: text("yenileme_ozet"),
    yenilemeBitis: zamanDamgasi("yenileme_bitis"),
    oncekiYenilemeOzet: text("onceki_yenileme_ozet"),
    yenilendi: zamanDamgasi("yenilendi"),
    kapsam: text("kapsam").notNull(),
    kaynak: text("kaynak").notNull(),
    olusturuldu: zamanDamgasi("olusturuldu").notNull().defaultNow(),
    sonKullanim: zamanDamgasi("son_kullanim"),
    iptal: zamanDamgasi("iptal"),
  },
  (t) => [
    uniqueIndex("mcp_jetonlar_erisim").on(t.erisimOzet),
    uniqueIndex("mcp_jetonlar_yenileme").on(t.yenilemeOzet),
    index("mcp_jetonlar_onceki").on(t.oncekiYenilemeOzet),
    index("mcp_jetonlar_onceki_erisim").on(t.oncekiErisimOzet),
  ],
);

/** Şifre denemesi ve kayıt isteği gibi şeyler için basit sayaç. */
export const sayaclar = pgTable("sayaclar", {
  anahtar: text("anahtar").primaryKey(),
  sayi: integer("sayi").notNull(),
  bitis: zamanDamgasi("bitis").notNull(),
});

export type Marka = typeof markalar.$inferSelect;
export type Hesap = typeof hesaplar.$inferSelect;
export type Video = typeof videolar.$inferSelect;
export type Paylasim = typeof paylasimlar.$inferSelect;
export type Hedef = typeof hedefler.$inferSelect;
export type Olay = typeof olaylar.$inferSelect;
export type McpJeton = typeof mcpJetonlar.$inferSelect;
