import { count } from "drizzle-orm";
import { ayarOku } from "./ayarlar";
import { boyutMetni } from "./boyut";
import { sema, veritabani } from "./db/baglanti";
import { hesaplariGetir, type HesapGorunum } from "./hesaplar";
import { claudeBaglantilari } from "./mcp/jetonlar";
import { depoBagli } from "./ortam";
import { paylasimlariGetir, type HedefTam, type PaylasimTam } from "./paylasimlar";
import { uygulamaDurumlari } from "./uygulamalar";
import { aylikIndirme, depoKullanimi, UCRETSIZ_INDIRME } from "./videolar";
import { gunBasi, okunakliZaman, yerelGun } from "./zaman";

/** Ana sayfada ve Claude'un "panel durumu" aracında kullanılan genel görünüm. */

const GUN_MS = 86_400_000;

export type Beklenen =
  | { tur: "hedef"; anahtar: string; paylasim: PaylasimTam; hedef: HedefTam }
  | { tur: "hesap"; anahtar: string; hesap: HesapGorunum }
  | { tur: "uyari"; anahtar: string; baslik: string; metin: string; href: string };

export type AkisGunu = { gun: string; bas: Date; ogeler: { an: Date; paylasim: PaylasimTam }[] };

export type Masa = {
  simdi: Date;
  dilim: string;
  onayBekleyen: PaylasimTam[];
  duzeltmede: PaylasimTam[];
  taslaklar: PaylasimTam[];
  /** Yukarıdaki listeler kesilir; gerçek sayılar burada. */
  sayilar: { onay: number; duzeltme: number; taslak: number };
  akis: AkisGunu[];
  bugun: { adet: number; siradaki: Date | null };
  beklenenler: Beklenen[];
  adimlar: { hesap: boolean; claude: boolean; video: boolean; paylasim: boolean };
};

/** Paylaşımın takvimdeki yeri */
export function yayinAni(p: PaylasimTam): Date {
  return p.zaman ?? p.onaylandi ?? p.olusturuldu;
}

/** Bu hesapta yöneticinin yapacağı bir iş var mı? */
export function sendenBekliyor(h: HedefTam): boolean {
  return ["hata", "belirsiz", "elle_bekliyor", "gelen_kutusunda"].includes(h.durum) || (h.durum === "yayinda" && Boolean(h.uyari) && !h.uyariGoruldu);
}

/** Saati bu kadar geçtiği hâlde başlamamış yayın, zamanlayıcının çalışmadığını gösterir. */
const BASLAMADI_MS = 10 * 60_000;

export async function masayiGetir(simdi = new Date()): Promise<Masa> {
  const dilim = await ayarOku("saatDilimi");
  const bugunBasi = gunBasi(simdi, dilim);
  const [onayBekleyen, duzeltmede, taslaklar, yayinlar, senden, hesaplar, uygulamalar, depo, depoSorunu, sayilar, indirme] = await Promise.all([
    paylasimlariGetir({ durumlar: ["onay_bekliyor"], eskidenYeniye: true, sinir: 30 }),
    paylasimlariGetir({ durumlar: ["duzeltme"], sinir: 20 }),
    paylasimlariGetir({ durumlar: ["taslak"], sinir: 20 }),
    paylasimlariGetir({ durumlar: ["onaylandi"], bas: bugunBasi, son: new Date(bugunBasi.getTime() + 8 * GUN_MS), eskidenYeniye: true, sinir: 80 }),
    paylasimlariGetir({ gorunum: "senden_beklenen", sinir: 40 }),
    hesaplariGetir(),
    uygulamaDurumlari(),
    depoKullanimi(),
    ayarOku("depoSorunu"),
    sayimlar(),
    aylikIndirme(),
  ]);

  const akis: AkisGunu[] = [];
  const cikacak = yayinlar
    .filter((p) => p.genel !== "iptal")
    .map((paylasim) => ({ an: yayinAni(paylasim), paylasim }))
    .sort((a, b) => a.an.getTime() - b.an.getTime());
  for (const o of cikacak) {
    const gun = yerelGun(o.an, dilim);
    const son = akis.at(-1);
    if (son?.gun === gun) son.ogeler.push(o);
    else akis.push({ gun, bas: gunBasi(o.an, dilim), ogeler: [o] });
  }
  const bugunku = akis.find((g) => g.gun === yerelGun(simdi, dilim))?.ogeler ?? [];

  const beklenenler: Beklenen[] = [
    ...senden.flatMap((paylasim) => paylasim.hedefler.filter(sendenBekliyor).map((hedef) => ({ tur: "hedef" as const, anahtar: hedef.id, paylasim, hedef }))),
    ...hesaplar.filter((h) => h.durum === "yeniden_bagla").map((hesap) => ({ tur: "hesap" as const, anahtar: hesap.id, hesap })),
  ];
  const uyari = (anahtar: string, baslik: string, metin: string, href: string) => beklenenler.push({ tur: "uyari", anahtar, baslik, metin, href });

  const baslamayan = cikacak.filter(
    (o) => o.an.getTime() < simdi.getTime() - BASLAMADI_MS && o.paylasim.kurulanSurum !== o.paylasim.surum && o.paylasim.hedefler.some((h) => h.durum === "bekliyor" && !h.sonraki),
  );
  for (const { paylasim: p } of baslamayan) {
    uyari(`baslamadi:${p.id}`, "Saati geldi ama yayın başlamadı", `${p.ad}. Panel birkaç dakikada bir yeniden deniyor. Uzun sürerse paylaşımı açıp saatini değiştir.`, `/paylasimlar/${p.id}`);
  }
  if (!depoBagli()) {
    uyari("depo-yok", "Video deposu bağlı değil", "Video yükleyebilmek için Vercel'de Blob deposu açılmalı.", "/kurulum");
  } else if (depoSorunu) {
    uyari("depo-sorun", "Video deposu çalışmıyor", depoSorunu, "/kurulum");
  } else if (depo.bayt > depo.sinir * 0.8) {
    uyari("depo-dolu", "Video deposu dolmak üzere", "Yayınlanmış videoları sil ya da daha erken silinmelerini seç. Yer kalmayınca yeni video yüklenemez.", "/ayarlar#depo");
  }
  if (indirme !== null && indirme > UCRETSIZ_INDIRME * 0.7) {
    uyari(
      "indirme",
      "Ücretsiz depo sınırına yaklaştın",
      `Son 30 günde yaklaşık ${boyutMetni(indirme)} indirildi, sınır ${boyutMetni(UCRETSIZ_INDIRME)}. Aşılırsa Vercel depoyu 30 gün kapatır ve yayın yapılamaz. Daha küçük videolar yükle ya da Vercel Pro'ya geç.`,
      "/ayarlar#depo",
    );
  }
  if (Object.values(uygulamalar).some((u) => u.okunamiyor)) {
    uyari("anahtar", "GIZLI_ANAHTAR değişmiş", "Hesapların izinleri açılamıyor, yayın yapılamaz. Ne yapacağın Kurulum sayfasında yazıyor.", "/kurulum");
  }
  const meta = uygulamalar.meta;
  if (meta.jetonVar && meta.jetonBitis && meta.jetonBitis.getTime() < simdi.getTime() + 7 * GUN_MS) {
    uyari("meta-jeton", "Instagram ve Facebook izni bitmek üzere", "Kendiliğinden yenilenemedi. Yeni jeton üretip yapıştır.", "/kurulum/meta");
  }
  for (const h of hesaplar) {
    if (h.platform !== "youtube" || h.durum !== "bagli" || !h.yenilemeBitis) continue;
    uyari(
      `youtube-deneme:${h.id}`,
      `${h.ad} kanalının izni ${okunakliZaman(h.yenilemeBitis, dilim, simdi)} bitecek`,
      "Google'da Publish app de, sonra kanalı bir kez yeniden bağla. İki düğme de hesabın sayfasında.",
      `/hesaplar/${h.id}`,
    );
  }

  return {
    simdi,
    dilim,
    onayBekleyen,
    duzeltmede,
    taslaklar,
    sayilar: { onay: sayilar.onay, duzeltme: sayilar.duzeltme, taslak: sayilar.taslak },
    akis,
    bugun: { adet: bugunku.length, siradaki: bugunku.find((o) => o.an > simdi)?.an ?? null },
    beklenenler,
    adimlar: { hesap: hesaplar.length > 0, claude: sayilar.claude, video: sayilar.video, paylasim: sayilar.onayli > 0 },
  };
}

async function sayimlar() {
  const db = await veritabani();
  const [baglantilar, [v], durumlar] = await Promise.all([
    claudeBaglantilari(),
    db.select({ n: count() }).from(sema.videolar).limit(1),
    db.select({ durum: sema.paylasimlar.durum, n: count() }).from(sema.paylasimlar).groupBy(sema.paylasimlar.durum),
  ]);
  const adet = (durum: PaylasimTam["durum"]) => durumlar.find((d) => d.durum === durum)?.n ?? 0;
  return { claude: baglantilar.length > 0, video: (v?.n ?? 0) > 0, onay: adet("onay_bekliyor"), duzeltme: adet("duzeltme"), taslak: adet("taslak"), onayli: adet("onaylandi") };
}
