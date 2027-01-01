/**
 * Saatler veritabanında UTC durur; panelde ve Claude'un gördüğü yanıtlarda
 * seçilen saat dilimine (varsayılan İstanbul) çevrilir.
 */

export const VARSAYILAN_DILIM = "Europe/Istanbul";

/** Verilen andaki saat dilimi farkı, dakika olarak (İstanbul için 180). */
export function dilimFarki(an: Date, dilim: string): number {
  const parca = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: dilim,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(an)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const yerel = Date.UTC(parca.year!, parca.month! - 1, parca.day!, parca.hour!, parca.minute!, parca.second!);
  return Math.round((yerel - Math.floor(an.getTime() / 1000) * 1000) / 60_000);
}

const YEREL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const TAM = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * "2026-01-24T19:30" gibi yerel saati ya da saat farkı yazılı bir ISO metnini
 * kesin ana çevirir. Tanınmayan ya da takvimde olmayan tarih için null döner.
 */
export function metindenZamana(metin: string, dilim: string): Date | null {
  const temiz = metin.trim();
  if (TAM.test(temiz)) {
    const an = new Date(temiz.replace(" ", "T"));
    return Number.isNaN(an.getTime()) ? null : an;
  }
  const e = YEREL.exec(temiz);
  if (!e) return null;
  const [y, a, g, s, d, sn] = e.slice(1).map((x) => Number(x ?? 0)) as [number, number, number, number, number, number];
  if (a < 1 || a > 12 || g < 1 || s > 23 || d > 59 || sn > 59) return null;
  const duz = Date.UTC(y, a - 1, g, s, d, sn);
  if (new Date(duz).getUTCDate() !== g) return null; // 31 Şubat gibi
  // Yaz saati geçişlerinde fark değişebildiği için iki kez hesaplanır.
  let an = duz - dilimFarki(new Date(duz), dilim) * 60_000;
  an = duz - dilimFarki(new Date(an), dilim) * 60_000;
  return new Date(an);
}

/** <input type="datetime-local"> için yerel saat: 2026-01-24T19:30 */
export function yerelGirdi(an: Date, dilim: string): string {
  return new Date(an.getTime() + dilimFarki(an, dilim) * 60_000).toISOString().slice(0, 16);
}

/** Yerel takvim günü: 2026-01-24 */
export function yerelGun(an: Date, dilim: string): string {
  return yerelGirdi(an, dilim).slice(0, 10);
}

export function saat(an: Date, dilim: string): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: dilim, hour: "2-digit", minute: "2-digit" }).format(an);
}

export function gunAdi(an: Date, dilim: string): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: dilim, day: "numeric", month: "long", weekday: "long" }).format(an);
}

/** "Bugün 19:30", "Yarın 09:00", "24 Ocak Cumartesi 19:30" */
export function okunakliZaman(an: Date, dilim: string, simdi = new Date()): string {
  const gun = yerelGun(an, dilim);
  const kac = Math.round((Date.parse(gun) - Date.parse(yerelGun(simdi, dilim))) / 86_400_000);
  const s = saat(an, dilim);
  if (kac === 0) return `Bugün ${s}`;
  if (kac === 1) return `Yarın ${s}`;
  if (kac === -1) return `Dün ${s}`;
  const yil = yerelGun(simdi, dilim).slice(0, 4) === gun.slice(0, 4) ? undefined : ("numeric" as const);
  const tarih = new Intl.DateTimeFormat("tr-TR", { timeZone: dilim, day: "numeric", month: "long", weekday: "long", year: yil }).format(an);
  return `${tarih} ${s}`;
}

export function gecenSure(an: Date, simdi = new Date()): string {
  const sn = Math.max(0, Math.round((simdi.getTime() - an.getTime()) / 1000));
  if (sn < 60) return "az önce";
  const dk = Math.floor(sn / 60);
  if (dk < 60) return `${dk} dakika önce`;
  const sa = Math.floor(dk / 60);
  if (sa < 24) return `${sa} saat önce`;
  const gun = Math.floor(sa / 24);
  return gun < 30 ? `${gun} gün önce` : `${Math.floor(gun / 30)} ay önce`;
}

/* ---- Cümle içinde saat ---- */

const BULUNMA: Record<number, string> = {
  0: "da",
  1: "de",
  2: "de",
  3: "te",
  4: "te",
  5: "te",
  6: "da",
  7: "de",
  8: "de",
  9: "da",
  10: "da",
  20: "de",
  30: "da",
  40: "ta",
  50: "de",
};

/** Saate okunuşuna uygun ek getirir: 19:30'da, 18:00'de, 20:15'te */
export function saatte(an: Date, dilim: string): string {
  const s = saat(an, dilim);
  const [sa, dk] = s.split(":").map(Number) as [number, number];
  const okunan = dk || sa;
  return `${s}'${BULUNMA[okunan % 10 || okunan] ?? "de"}`;
}

/** Cümle ortasında: "bugün 19:30", "yarın 09:00", "24 Ocak Cumartesi 19:30" */
export function cumledeZaman(an: Date, dilim: string, simdi = new Date()): string {
  const tam = okunakliZaman(an, dilim, simdi);
  return tam.charAt(0).toLocaleLowerCase("tr") + tam.slice(1);
}

/** "bugün 19:30'da", "yarın 09:00'da", "24 Ocak Cumartesi 19:30'da" */
export function okunakliZamanda(an: Date, dilim: string, simdi = new Date()): string {
  const tam = cumledeZaman(an, dilim, simdi);
  return `${tam.slice(0, tam.lastIndexOf(" "))} ${saatte(an, dilim)}`;
}

/** Yerel takvim gününün başladığı an */
export function gunBasi(an: Date, dilim: string): Date {
  return metindenZamana(`${yerelGun(an, dilim)}T00:00`, dilim)!;
}

/** Cümle başı: ilk harf büyür. */
export function buyukBasla(metin: string): string {
  return metin.charAt(0).toLocaleUpperCase("tr") + metin.slice(1);
}

/** 26 -> "26 saniye", 75 -> "1 dakika 15 saniye" */
export function sureMetni(sn: number | null | undefined): string {
  if (!sn) return "";
  const t = Math.max(1, Math.round(sn));
  const [sa, dk, s] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  return [sa && `${sa} saat`, dk && `${dk} dakika`, !sa && s && `${s} saniye`].filter(Boolean).join(" ");
}
