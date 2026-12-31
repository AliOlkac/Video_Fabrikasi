import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";
import type { IncomingMessage } from "node:http";
import { Agent, request } from "node:https";
import { AcikHata } from "../hata";

/**
 * Claude'un verdiği bir adresten dosya indirirken kullanılan kapı.
 *
 * Adres dışarıdan geldiği için yalnızca herkese açık HTTPS sunucularına gidilir.
 * İç ağ adresleri engellenir ve bağlantı, denetlenen IP'nin kendisine kurulur;
 * böylece denetimden sonra adresin başka yere çözülmesi işe yaramaz.
 */

const yasak = new BlockList();
for (const [ag, bit] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  yasak.addSubnet(ag, bit, "ipv4");
}
for (const [ag, bit] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  yasak.addSubnet(ag, bit, "ipv6");
}

export function acikAdresMi(ip: string): boolean {
  const tur = isIP(ip);
  if (tur === 4) return !yasak.check(ip, "ipv4");
  if (tur === 6) {
    // IPv4'ü IPv6 içine saran adresler (::ffff:127.0.0.1) IPv4 kurallarına bakar.
    const sarili = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (sarili) return acikAdresMi(sarili[1]!);
    if (/^::ffff:/i.test(ip)) return false;
    return !yasak.check(ip, "ipv6");
  }
  return false;
}

export class AdresReddedildi extends AcikHata {
  constructor(mesaj: string) {
    super(mesaj);
    this.name = "AdresReddedildi";
  }
}

export function adresiDenetle(adres: string): URL {
  let url: URL;
  try {
    url = new URL(adres);
  } catch {
    throw new AdresReddedildi("Bu geçerli bir internet adresi değil.");
  }
  if (url.protocol !== "https:") throw new AdresReddedildi("Yalnızca https:// ile başlayan adresler kabul edilir.");
  if (url.username || url.password) throw new AdresReddedildi("Adresin içinde kullanıcı adı ya da şifre olmamalı.");
  if (url.port && url.port !== "443") throw new AdresReddedildi("Yalnızca standart HTTPS bağlantı noktası kullanılabilir.");
  return url;
}

async function acikIpBul(sunucu: string): Promise<LookupAddress> {
  const ad = sunucu.replace(/^\[|\]$/g, "");
  if (isIP(ad)) {
    if (!acikAdresMi(ad)) throw new AdresReddedildi("Bu adres dışarıya açık bir sunucu değil.");
    return { address: ad, family: isIP(ad) };
  }
  let adresler: LookupAddress[];
  try {
    adresler = await lookup(ad, { all: true, verbatim: true });
  } catch {
    throw new AdresReddedildi("Adresteki sunucu bulunamadı.");
  }
  if (adresler.length === 0 || adresler.some((a) => !acikAdresMi(a.address))) {
    throw new AdresReddedildi("Bu adres dışarıya açık bir sunucu değil.");
  }
  return adresler[0]!;
}

export type IndirmeYaniti = { durum: number; basliklar: IncomingMessage["headers"]; govde: IncomingMessage; url: URL };

/** Güvenli GET. Yönlendirmeleri de tek tek denetler. Çağıran, gövdeyi tüketmeli ya da kapatmalıdır. */
export async function guvenliGet(adres: string, secenek: { basliklar?: Record<string, string>; zamanAsimiMs?: number; yonlendirme?: number } = {}): Promise<IndirmeYaniti> {
  let url = adresiDenetle(adres);
  const enCok = secenek.yonlendirme ?? 5;
  for (let i = 0; i <= enCok; i++) {
    const ip = await acikIpBul(url.hostname);
    const yanit = await tekIstek(url, ip, secenek.basliklar ?? {}, secenek.zamanAsimiMs ?? 20_000);
    const durum = yanit.statusCode ?? 0;
    if (durum >= 300 && durum < 400 && yanit.headers.location) {
      yanit.destroy();
      if (i === enCok) break;
      url = adresiDenetle(new URL(yanit.headers.location, url).toString());
      continue;
    }
    return { durum, basliklar: yanit.headers, govde: yanit, url };
  }
  throw new AdresReddedildi("Adres çok fazla yönlendirme yapıyor.");
}

function tekIstek(url: URL, ip: LookupAddress, basliklar: Record<string, string>, zamanAsimiMs: number): Promise<IncomingMessage> {
  return new Promise((tamam, ret) => {
    const ajan = new Agent({ keepAlive: false });
    const istek = request(
      url,
      {
        method: "GET",
        agent: ajan,
        headers: { "user-agent": "VideoFabrikasi/1.0", accept: "*/*", ...basliklar },
        // Bağlantı, az önce denetlenen IP'ye kurulur; ad ikinci kez çözülmez.
        lookup: (_ad, secenekler, geri) => {
          if (typeof secenekler === "object" && secenekler.all) {
            (geri as unknown as (h: null, a: LookupAddress[]) => void)(null, [ip]);
          } else {
            geri(null, ip.address, ip.family);
          }
        },
      },
      tamam,
    );
    istek.setTimeout(zamanAsimiMs, () => istek.destroy(new Error("Sunucu zamanında yanıt vermedi.")));
    istek.on("error", ret);
    istek.end();
  });
}
