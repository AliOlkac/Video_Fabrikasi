import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { sema, veritabani } from "@/lib/db/baglanti";
import type { Hesap, Marka, Video } from "@/lib/db/sema";
import { sifrele } from "@/lib/guvenlik/sifreleme";
import { yeniKimlik } from "@/lib/kimlik";
import { markaEkle } from "@/lib/markalar";
import { PLATFORMLAR, type Platform } from "@/lib/platformlar/tipler";
import { META_IZINLERI } from "@/lib/platformlar/meta";
import { metaJetonuYaz, uygulamaKaydet } from "@/lib/uygulamalar";
import { SAHTE_UYGULAMA, SahteDunya } from "./dunya";

/**
 * Testler gerçek bir PostgreSQL ister. Başka bir adres kullanmak için
 * TEST_VERITABANI değişkenini ver; her test dosyası kendi veritabanını açar.
 */
const YONETIM = process.env.TEST_VERITABANI ?? "postgres://postgres@127.0.0.1:55432/postgres";

export async function yeniVeritabani(): Promise<() => Promise<void>> {
  const ad = `vf_${randomBytes(6).toString("hex")}`;
  const calistir = async (sql: string) => {
    const c = new Client({ connectionString: YONETIM });
    await c.connect();
    await c.query(sql).finally(() => c.end());
  };
  await calistir(`create database ${ad}`);
  const u = new URL(YONETIM);
  u.pathname = `/${ad}`;
  process.env.DATABASE_URL = u.toString();
  return () => calistir(`drop database if exists ${ad} with (force)`);
}

export async function dunyaKur(port = 0): Promise<SahteDunya> {
  const dunya = await new SahteDunya().baslat(port);
  process.env.VF_TEST_PLATFORM = dunya.kok;
  process.env.VERCEL_BLOB_API_URL = `${dunya.kok}/blob`;
  return dunya;
}

/* ---- Örnek dosya: başlıkları doğru, içi rastgele MP4 ---- */

const kutu = (tur: string, ...icerik: Buffer[]) => {
  const govde = Buffer.concat(icerik);
  const bas = Buffer.alloc(8);
  bas.writeUInt32BE(govde.byteLength + 8, 0);
  bas.write(tur, 4, "latin1");
  return Buffer.concat([bas, govde]);
};

export function sahteMp4(s: { sureSn?: number; genislik?: number; yukseklik?: number; boyut?: number } = {}): Buffer {
  const { sureSn = 30, genislik = 1080, yukseklik = 1920, boyut = 300_000 } = s;
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(Math.round(sureSn * 1000), 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeInt32BE(0x10000, 40);
  tkhd.writeInt32BE(0x10000, 56);
  tkhd.writeUInt32BE(genislik * 65536, 76);
  tkhd.writeUInt32BE(yukseklik * 65536, 80);
  const hdlr = Buffer.alloc(24);
  hdlr.write("vide", 8, "latin1");
  const bas = Buffer.concat([kutu("ftyp", Buffer.from("isom\0\0\0\0isom", "latin1")), kutu("moov", kutu("mvhd", mvhd), kutu("trak", kutu("tkhd", tkhd), kutu("mdia", kutu("hdlr", hdlr))))]);
  return Buffer.concat([bas, kutu("mdat", randomBytes(Math.max(0, boyut - bas.byteLength - 8)))]);
}

/* ---- Hazır kayıtlar ---- */

export async function uygulamalariKur(): Promise<void> {
  await uygulamaKaydet("youtube", { istemciKimligi: SAHTE_UYGULAMA.google[0], istemciSirri: SAHTE_UYGULAMA.google[1] });
  await uygulamaKaydet("tiktok", { istemciKimligi: SAHTE_UYGULAMA.tiktok[0], istemciSirri: SAHTE_UYGULAMA.tiktok[1] });
  await uygulamaKaydet("meta", { istemciKimligi: SAHTE_UYGULAMA.meta[0], istemciSirri: SAHTE_UYGULAMA.meta[1] });
  await metaJetonuYaz("EAAtest", null, []);
}

const BAGLI: Record<Platform, { harici: string; erisim: string; yenileme: string | null; kapsamlar: string[]; bilgi: Record<string, unknown> }> = {
  youtube: { harici: "UC_test", erisim: "yt-erisim", yenileme: "yt-yenileme", kapsamlar: ["https://www.googleapis.com/auth/youtube"], bilgi: { yuklemeler: "UU_UC_test", uzunVideo: "allowed" } },
  tiktok: { harici: "tt_open_1", erisim: "tt-erisim", yenileme: "tt-yenileme", kapsamlar: ["user.info.basic", "video.upload"], bilgi: {} },
  instagram: { harici: "178400", erisim: "EAAtest", yenileme: null, kapsamlar: [...META_IZINLERI.instagram], bilgi: {} },
  facebook: { harici: "900100", erisim: "EAAsayfa", yenileme: null, kapsamlar: [...META_IZINLERI.facebook], bilgi: {} },
};

export async function hesapKoy(platform: Platform, s: Partial<Hesap> = {}): Promise<Hesap> {
  const db = await veritabani();
  const b = BAGLI[platform];
  const harici = s.hariciKimlik ?? b.harici;
  const [h] = await db
    .insert(sema.hesaplar)
    .values({
      id: yeniKimlik("hes"),
      platform,
      hariciKimlik: harici,
      ad: `Deneme ${platform}`,
      kapsamlar: b.kapsamlar,
      bilgi: b.bilgi,
      erisim: sifrele(b.erisim, `hesap:${platform}:${harici}:erisim`),
      yenileme: b.yenileme ? sifrele(b.yenileme, `hesap:${platform}:${harici}:yenileme`) : null,
      erisimBitis: b.yenileme ? new Date(Date.now() + 3_600_000) : null,
      ...s,
    })
    .returning();
  return h!;
}

export async function markaVeHesaplar(ad = "Deneme"): Promise<{ marka: Marka; hesap: Record<Platform, Hesap> }> {
  const marka = await markaEkle({ ad });
  const hesap = {} as Record<Platform, Hesap>;
  for (const p of PLATFORMLAR) hesap[p] = await hesapKoy(p, { markaId: marka.id });
  return { marka, hesap };
}

export async function videoKoy(dunya: SahteDunya, s: Parameters<typeof sahteMp4>[0] & { ad?: string; kapak?: boolean } = {}): Promise<Video & { veri: Buffer }> {
  const db = await veritabani();
  const id = yeniKimlik("vid");
  const veri = sahteMp4(s);
  const yol = `video/${id}/a.mp4`;
  const [v] = await db
    .insert(sema.videolar)
    .values({
      id,
      ad: s.ad ?? "Deneme videosu",
      durum: "hazir",
      kaynak: "panel",
      tur: "video/mp4",
      dosyaYolu: yol,
      dosyaUrl: dunya.dosyaKoy(yol, veri),
      boyut: veri.byteLength,
      sureSn: s.sureSn ?? 30,
      genislik: s.genislik ?? 1080,
      yukseklik: s.yukseklik ?? 1920,
      ...(s.kapak ? { kapakUrl: dunya.dosyaKoy(`kapak/${id}/k.jpg`, Buffer.from("jpg"), "image/jpeg"), kapakYolu: `kapak/${id}/k.jpg` } : {}),
    })
    .returning();
  return { ...v!, veri };
}
