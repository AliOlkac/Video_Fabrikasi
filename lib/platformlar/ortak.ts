import type { Hedef, Hesap, HedefDurumu, Istatistik, Video } from "../db/sema";
import { AcikHata } from "../hata";
import type { Platform } from "./tipler";

/**
 * Platformlardan gelen hata. Mesaj, panelde ve Claude'da aynen gösterilir;
 * bu yüzden Türkçe ve ne yapılacağını söyleyen bir cümle olmalıdır.
 */
export class PlatformHatasi extends AcikHata {
  readonly kod: string;
  /** Yeniden denemek işe yaramaz (yanlış ayar, reddedilen video...). */
  readonly kalici: boolean;
  /** Hesabın izni düşmüş; yönetici yeniden bağlamalı. */
  readonly yenidenBagla: boolean;
  /** Yeniden denemeden önce beklenmesi istenen süre. */
  readonly bekleSn: number | null;
  /** Platformun kendi sözleri, genelde İngilizce. Ekranda yalnızca "Teknik bilgi" altında görünür. */
  readonly teknik: string | null;

  constructor(mesaj: string, s: { kod?: string; kalici?: boolean; yenidenBagla?: boolean; bekleSn?: number; teknik?: string | null } = {}) {
    super(mesaj);
    this.name = "PlatformHatasi";
    this.kod = s.kod ?? "platform";
    this.yenidenBagla = s.yenidenBagla ?? false;
    this.kalici = s.kalici ?? this.yenidenBagla;
    this.bekleSn = s.bekleSn ?? null;
    this.teknik = s.teknik?.trim().slice(0, 300) || null;
  }
}

/** Yanıt hiç gelmedi: isteğin karşı tarafta işlenip işlenmediği bilinmiyor. */
export class YanitGelmedi extends PlatformHatasi {
  constructor(sunucu: string) {
    super(`${sunucu} sunucusuna ulaşılamadı.`, { kod: "ag" });
    this.name = "YanitGelmedi";
  }
}

export type Yanit = { durum: number; basliklar: Headers; veri: unknown; metin: string };

type IstekSecenegi = {
  yontem?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD";
  sorgu?: Record<string, string | number | boolean | undefined>;
  basliklar?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string | number | boolean | undefined>;
  /** Alanlarla birlikte dosya parçası da taşıyan form */
  dosyali?: FormData;
  govde?: Uint8Array<ArrayBuffer>;
  /** Büyük dosya belleğe alınmadan, okundukça gönderilir. */
  akis?: { govde: ReadableStream<Uint8Array>; boyut: number };
  zamanAsimiMs?: number;
};

/**
 * Platform istekleri buradan geçer. HTTP hatasında istisna atmaz: her platform
 * kendi hata biçimini kendisi yorumlar. Yalnızca bağlantı kurulamazsa atar.
 */
export async function istek(adres: string, s: IstekSecenegi = {}): Promise<Yanit> {
  const url = new URL(testAdresi(adres));
  for (const [k, v] of Object.entries(s.sorgu ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));

  const basliklar: Record<string, string> = { accept: "application/json", ...s.basliklar };
  let govde: BodyInit | undefined;
  if (s.json !== undefined) {
    basliklar["content-type"] ??= "application/json; charset=UTF-8";
    govde = JSON.stringify(s.json);
  } else if (s.form) {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(s.form)) if (v !== undefined) form.set(k, String(v));
    govde = form;
  } else if (s.akis) {
    // Boyut açıkça yazılmazsa istek parça parça gider ve bazı sunucular kabul etmez.
    basliklar["content-length"] = String(s.akis.boyut);
    govde = s.akis.govde;
  } else {
    govde = s.dosyali ?? s.govde;
  }

  let yanit: Response;
  let metin: string;
  try {
    yanit = await fetch(url, {
      method: s.yontem ?? (govde ? "POST" : "GET"),
      headers: basliklar,
      body: govde,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(s.zamanAsimiMs ?? 60_000),
      ...(s.akis ? { duplex: "half" } : {}),
    } as RequestInit);
    metin = await yanit.text();
  } catch {
    // Adreste anahtar bulunabildiği için asıl hata metni kayda geçirilmez.
    throw new YanitGelmedi(new URL(adres).hostname);
  }
  let veri: unknown = null;
  try {
    veri = metin ? JSON.parse(metin) : null;
  } catch {
    veri = null;
  }
  return { durum: yanit.status, basliklar: yanit.headers, veri, metin };
}

/**
 * Testlerde platform istekleri sahte sunucuya yönlenir. Hesap anahtarları bu isteklerin
 * içinde olduğu için canlıda yok sayılır ve bilgisayarın dışındaki bir adrese hiç yönlenmez.
 */
export function testAdresi(adres: string): string {
  const kok = process.env.VF_TEST_PLATFORM;
  if (!kok || process.env.VERCEL || process.env.VERCEL_DEPLOYMENT_ID) return adres;
  if (!["localhost", "127.0.0.1"].includes(new URL(kok).hostname)) return adres;
  const u = new URL(adres);
  return `${kok}/${u.hostname}${u.pathname}${u.search}`;
}

export function nesne(deger: unknown): Record<string, unknown> {
  return deger && typeof deger === "object" && !Array.isArray(deger) ? (deger as Record<string, unknown>) : {};
}

export function dizi(deger: unknown): Record<string, unknown>[] {
  return Array.isArray(deger) ? deger.map(nesne) : [];
}

export function yazi(deger: unknown): string | null {
  return typeof deger === "string" && deger ? deger : null;
}

export function sayi(deger: unknown): number | undefined {
  const n = typeof deger === "string" ? Number(deger) : deger;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

/** Bir platforma bağlanınca gelen, panele eklenebilecek hesap. */
export type Aday = {
  platform: Platform;
  hariciKimlik: string;
  ad: string;
  kullaniciAdi: string | null;
  resimUrl: string | null;
  erisim: string;
  erisimBitis: string | null;
  yenileme: string | null;
  yenilemeBitis: string | null;
  kapsamlar: string[];
  bilgi: Record<string, unknown>;
};

export type Uygulama = { istemciKimligi: string; istemciSirri: string; secenekler: Record<string, unknown> };

export type Jetonlar = {
  erisim: string;
  erisimBitis: Date | null;
  yenileme?: string | null;
  yenilemeBitis?: Date | null;
};

/** Bir hedefi yayınlarken platform modülünün eline verilenler. */
export type YayinIsi = {
  hedef: Hedef;
  hesap: Hesap;
  video: Video;
  jeton: string;
  uygulama: Uygulama;
  /** Yarım kalan işin kaydı; `kaydet` ile güncellenir. */
  adim: Record<string, unknown>;
  kaydet: (adim: Record<string, unknown>, asama?: string) => Promise<void>;
  /** Bu çalıştırmada kalan süre, milisaniye. */
  kalanMs: () => number;
};

export type YayinSonucu =
  | {
      tur: "bitti";
      durum: Extract<HedefDurumu, "yayinda" | "gelen_kutusunda">;
      hariciKimlik: string | null;
      baglanti: string | null;
      uyari?: string | null;
    }
  | { tur: "bekle"; saniye: number; asama: string }
  | { tur: "belirsiz"; mesaj: string };

/**
 * Videonun çıkmış olabileceğini gösteren iz. Platform modülleri, videoyu herkese
 * açabilecek isteği göndermeden hemen önce `gitti: true` yazar; platform kesin
 * "hayır" derse izi siler. Bu iz varken video kendiliğinden yeniden yüklenmez.
 */
export function cikmisOlabilir(adim: Record<string, unknown>): boolean {
  return adim.gitti === true;
}

/**
 * Yayından sonra yapılan kontrol. "Kabul edildi" yanıtı videonun gerçekten
 * göründüğü anlamına gelmediği için platforma birkaç dakika sonra yeniden sorulur.
 *
 * `reddedildi`: platform aldığı videoyu yayına koymadı. `sorunlu`: video yayında
 * ama görünmüyor ya da kaldırılmış; yöneticinin bakması gerekir.
 */
export type KontrolSonucu = {
  durum: "yayinda" | "bekliyor" | "sorunlu" | "reddedildi";
  /** Gönderinin platformdaki numarası sonradan öğrenildiyse */
  hariciKimlik?: string | null;
  baglanti?: string | null;
  uyari?: string | null;
  istatistik?: Istatistik;
};

export type YetkiIstegi = { uygulama: Uygulama; donus: string; durum: string; dogrulayici: string };
export type KodDegisimi = { uygulama: Uygulama; donus: string; kod: string; dogrulayici: string };
export type HesapErisimi = { jeton: string; hesap: Hesap; uygulama: Uygulama };

/** Tarayıcıda izin alarak hesap bağlama: Google ve TikTok. Meta tek jetonla çalışır, bkz. `meta.ts`. */
export type BaglantiModulu = {
  yetkiAdresi: (a: YetkiIstegi) => string;
  adaylariAl: (a: KodDegisimi) => Promise<Aday[]>;
  /** Süresi dolan jetonu yeniler. */
  yenile: (uygulama: Uygulama, eski: { erisim: string; yenileme: string | null }) => Promise<Jetonlar>;
};

/** Yayın tarafı: dört platform için birer tane. */
export type YayinModulu = {
  yayinla: (is: YayinIsi) => Promise<YayinSonucu>;
  kontrolEt: (a: HesapErisimi & { hedef: Hedef }) => Promise<KontrolSonucu>;
  /** Hesap hâlâ bağlı mı? Güncel ad ve resmi döner. */
  hesapBilgisi: (a: HesapErisimi) => Promise<{ ad: string; kullaniciAdi: string | null; resimUrl: string | null }>;
};

export type { Istatistik };

export const bekle = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
