import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Testlerde internetin yerine geçen sunucu: YouTube, TikTok, Instagram, Facebook
 * ve Vercel Blob'un bizi ilgilendiren kısmı. Yalnızca yanıt vermez, platformun
 * kurallarını da denetler; çiğnenen kural `ihlaller` listesine düşer.
 *
 * Adres biçimi: http://127.0.0.1:PORT/{gerçek sunucu adı}/{yol}
 */

type Json = Record<string, unknown>;

export type Istek = {
  yontem: string;
  sunucu: string;
  yol: string;
  sorgu: URLSearchParams;
  basliklar: IncomingHttpHeaders;
  govde: Buffer;
  /** Form gövdesi ya da sorgu; Meta ikisini de kabul eder. */
  alan: (ad: string) => string | null;
  json: Json;
};

type Ariza = {
  kosul: (i: Istek) => boolean;
  /** kopar: istek hiç işlenmez. isle-kopar: işlenir ama yanıt yolda kaybolur. yanit: hazır yanıt döner. gecik: geç yanıtlanır. */
  tur: "kopar" | "isle-kopar" | "yanit" | "gecik";
  ms?: number;
  durum?: number;
  yanit?: unknown;
  kac: number;
};

export type YoutubeVideosu = { id: string; kaynak: Json; veri: Buffer; yayin: string; sorgu: string };
type Oturum = { id: string; kaynak: Json; boyut: number; veri: Buffer; bitti: Json | null; sorgu: string };
type TiktokGonderisi = { id: string; tur: "taslak" | "dogrudan"; boyut: number; parca: number; adet: number; veri: Buffer; bilgi: Json; durum: string };
type Kapsayici = { id: string; hesap: string; alanlar: Json; veri: Buffer; kalanSorgu: number; durum: string; aciklama: string };
export type InstagramGonderisi = { id: string; hesap: string; metin: string; zaman: string; kapsayici: Kapsayici };
type FacebookVideosu = {
  id: string;
  sayfa: string;
  tur: "reels" | "video";
  veri: Buffer;
  boyut: number;
  metin: string;
  yayinSayisi: number;
  /** Kaç soruş daha "işleniyor" denecek */
  kalanIsleme: number;
  alanlar: Json;
};

const UYGULAMA = {
  google: ["123456-deneme.apps.googleusercontent.com", "google-sir-google-sir-google-sir"],
  tiktok: ["awdenemekimlik12", "denemesirdenemesirdenemesir1234"],
  meta: ["111222333444", "0123456789abcdef0123456789abcdef"],
} as const;
export const SAHTE_UYGULAMA = UYGULAMA;

export class SahteDunya {
  private sunucu!: Server;
  kok = "";
  /** Depodaki dosyaların herkese açık adresi bununla başlar; boşsa bu sunucunun kendisi. */
  depoAdresi = "";
  ihlaller: string[] = [];
  gunluk: string[] = [];
  private arizalar: Ariza[] = [];

  depo = new Map<string, { veri: Buffer; tur: string }>();
  private parcali = new Map<string, Map<number, Buffer>>();
  private depoKullanilan = new Set<string>();

  youtube = {
    kanallar: [{ id: "UC_test", ad: "Deneme Kanalı", kullanici: "@deneme" }],
    videolar: [] as YoutubeVideosu[],
    oturumlar: new Map<string, Oturum>(),
    gecerliJetonlar: new Set(["yt-erisim"]),
    yenilemeler: new Set(["yt-yenileme"]),
    /** Yüklenen videonun gerçekte alacağı görünürlük; null = istenen */
    zorlaGizlilik: null as string | null,
    islemDurumu: "succeeded",
    /** "rejected" ya da "failed": YouTube yüklenen videoyu sonradan geri çevirir. */
    yuklemeDurumu: "processed",
    redNedeni: null as string | null,
    /** Kanal telefonla doğrulanmamışsa özel kapak kabul edilmez. */
    kapakIzni: true,
    kapaklar: new Map<string, { veri: Buffer; tur: string }>(),
    yenilemeOmru: null as number | null,
  };
  tiktok = {
    gonderiler: [] as TiktokGonderisi[],
    gecerliJetonlar: new Set(["tt-erisim"]),
    yenileme: "tt-yenileme",
    kapsam: "user.info.basic,video.upload",
    sonDurum: "SEND_TO_USER_INBOX",
    basarisizlik: "",
  };
  meta = {
    jeton: "EAAtest",
    jetonTuru: "SYSTEM_USER",
    jetonBitis: 0,
    izinler: [
      "business_management",
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "instagram_basic",
      "instagram_content_publish",
      "instagram_manage_insights",
      "read_insights",
      "pages_manage_engagement",
    ],
    sayfalar: [{ id: "900100", ad: "Deneme Sayfası", jeton: "EAAsayfa", yetkiler: ["CREATE_CONTENT", "MANAGE"] }],
    instagram: [{ id: "178400", kullanici: "deneme", ad: "Deneme IG", sayfa: "900100" as string | null }],
    /** Kapsayıcının FINISHED olması için kaç kez sorulmalı */
    hazirlikSorgusu: 1,
    kapsayicilar: new Map<string, Kapsayici>(),
    gonderiler: [] as InstagramGonderisi[],
    /** Yayınlanan kapsayıcı yine de "hazır" görünsün mü? Instagram'ın kendi durumu gecikebiliyor. */
    durumGecikir: false,
    /** Instagram videoyu adresten çekebilsin mi? */
    adrestenCeker: true,
    videolar: new Map<string, FacebookVideosu>(),
    oturumlar: new Map<string, string>(),
    /** Yayınla isteğinden sonra Facebook kaç soruş boyunca "işleniyor" desin? */
    islemeSorgusu: 0,
    /** Facebook'un videoyu geri çevirdiği aşama. belge: Meta belgesindeki örnek, aşama "başlamadı" görünürken hata verir. */
    geriCeviren: null as "isleme" | "yayin" | "belge" | null,
    /** Facebook yayınla isteğine bu kadar kez "tamam" der ama hiçbir şey başlatmaz. */
    bosTamam: 0,
  };

  private sayac = 0;
  private no(onek: string): string {
    this.sayac += 1;
    return `${onek}${String(this.sayac).padStart(6, "0")}`;
  }

  async baslat(port = 0): Promise<this> {
    this.sunucu = createServer((req, res) => {
      const parcalar: Buffer[] = [];
      req.on("data", (p: Buffer) => parcalar.push(p));
      req.on("end", () => {
        const govde = Buffer.concat(parcalar);
        const u = new URL(req.url ?? "/", "http://x");
        const [, sunucu = "", ...kalan] = u.pathname.split("/");
        const tur = req.headers["content-type"] ?? "";
        const form = tur.startsWith("application/x-www-form-urlencoded") ? new URLSearchParams(govde.toString("utf8")) : new URLSearchParams();
        let json: Json = {};
        if (tur.startsWith("application/json") && govde.length) {
          try {
            json = JSON.parse(govde.toString("utf8")) as Json;
          } catch {
            this.ihlaller.push(`Bozuk JSON: ${req.url}`);
          }
        }
        const istek: Istek = {
          yontem: req.method ?? "GET",
          sunucu,
          yol: `/${kalan.join("/")}`,
          sorgu: u.searchParams,
          basliklar: req.headers,
          govde,
          alan: (ad) => form.get(ad) ?? u.searchParams.get(ad),
          json,
        };
        if (req.headers["transfer-encoding"] && sunucu !== "blob") this.ihlaller.push(`Parça parça (chunked) gönderim: ${sunucu}${istek.yol}`);
        void this.karsila(istek, res).catch((hata) => {
          this.ihlaller.push(`Sahte sunucu çöktü: ${String(hata)}`);
          res.writeHead(500).end();
        });
      });
    });
    this.sunucu.keepAliveTimeout = 1000;
    await new Promise<void>((r) => this.sunucu.listen(port, "127.0.0.1", r));
    this.kok = `http://127.0.0.1:${(this.sunucu.address() as AddressInfo).port}`;
    return this;
  }

  async durdur(): Promise<void> {
    this.sunucu.closeAllConnections();
    await new Promise((r) => this.sunucu.close(r));
  }

  ariza(kosul: (i: Istek) => boolean, tur: Ariza["tur"], s: { durum?: number; yanit?: unknown; kac?: number; ms?: number } = {}): void {
    this.arizalar.push({ kosul, tur, durum: s.durum, yanit: s.yanit, ms: s.ms, kac: s.kac ?? 1 });
  }

  arizalariSil(): void {
    this.arizalar = [];
  }

  /** Depoya doğrudan dosya koyar ve herkese açık adresini verir. */
  dosyaKoy(yol: string, veri: Buffer, tur = "video/mp4"): string {
    this.depo.set(yol, { veri, tur });
    return this.dosyaAdresi(yol);
  }

  private dosyaAdresi(yol = ""): string {
    return `${this.depoAdresi || `${this.kok}/dosya`}/${yol}`;
  }

  private async karsila(i: Istek, res: ServerResponse): Promise<void> {
    const satir = `${i.yontem} ${i.sunucu}${i.yol}`;
    this.gunluk.push(satir);
    const ariza = this.arizalar.find((a) => a.kac > 0 && a.kosul(i));
    if (ariza) {
      ariza.kac -= 1;
      if (ariza.tur === "yanit") return gonder(res, ariza.durum ?? 500, ariza.yanit ?? {});
      if (ariza.tur === "gecik") await new Promise((r) => setTimeout(r, ariza.ms ?? 200));
      else {
        if (ariza.tur === "isle-kopar") await this.yonlendir(i, null);
        res.socket?.destroy();
        return;
      }
    }
    const y = await this.yonlendir(i, res);
    if (y) gonder(res, y.durum, y.metin ?? y.veri, y.basliklar);
  }

  private async yonlendir(i: Istek, res: ServerResponse | null): Promise<Yanit | null> {
    switch (i.sunucu) {
      case "blob":
        return this.blob(i);
      case "dosya":
        return this.dosya(i, res);
      case "oauth2.googleapis.com":
        return this.googleJeton(i);
      case "www.googleapis.com":
        return this.youtubeApi(i);
      case "open.tiktokapis.com":
        return this.tiktokApi(i);
      case "open-upload.tiktokapis.com":
        return this.tiktokYukleme(i);
      case "graph.facebook.com":
        return this.graf(i);
      case "graph-video.facebook.com":
        return this.facebookVideo(i);
      case "rupload.facebook.com":
        return this.metaYukleme(i);
      default:
        this.ihlaller.push(`Bilinmeyen sunucu: ${i.sunucu}${i.yol}`);
        return { durum: 404, veri: {} };
    }
  }

  /* ---- Vercel Blob ---- */

  private blob(i: Istek): Yanit {
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET,PUT,POST,OPTIONS",
      "access-control-expose-headers": "*",
    };
    const ok = (veri: unknown): Yanit => ({ durum: 200, veri, basliklar: cors });
    const hata = (durum: number, code: string, message = code): Yanit => ({ durum, veri: { error: { code, message } }, basliklar: cors });
    if (i.yontem === "OPTIONS") return ok({});
    const yetkili = i.basliklar.authorization === "Bearer vercel_blob_rw_testdepo_sir";
    const kayit = (yol: string) => {
      const d = this.depo.get(yol)!;
      return {
        url: this.dosyaAdresi(yol),
        downloadUrl: `${this.dosyaAdresi(yol)}?download=1`,
        pathname: yol,
        size: d.veri.byteLength,
        contentType: d.tur,
        contentDisposition: "inline",
        cacheControl: "public, max-age=2592000",
        uploadedAt: new Date().toISOString(),
        etag: `"${createHash("md5").update(d.veri).digest("hex")}"`,
      };
    };
    if (i.yol === "/signed-token") {
      if (!yetkili) return hata(403, "forbidden");
      const kapsam = Buffer.from(JSON.stringify({ storeId: "testdepo", ...i.json })).toString("base64url");
      return ok({ delegationToken: `${kapsam}.imza`, clientSigningToken: "istemci-imza", validUntil: i.json.validUntil });
    }
    if (i.yol === "/delete") {
      if (!yetkili) return hata(403, "forbidden");
      for (const x of (i.json.urls as string[]) ?? []) this.depo.delete(x.replace(this.dosyaAdresi(), ""));
      return ok(null);
    }
    if (i.yontem === "GET") {
      if (!yetkili) return hata(403, "forbidden");
      const yol = (i.sorgu.get("url") ?? "").replace(this.dosyaAdresi(), "");
      return this.depo.has(yol) ? ok(kayit(yol)) : hata(404, "not_found");
    }
    const yol = i.sorgu.get("pathname") ?? "";
    let uzerineYaz = i.basliklar["x-allow-overwrite"] === "1";
    if (!yetkili) {
      // Süreli adres: yalnızca izin verilen dosyaya, izin verilen türde ve bir kez.
      const [kapsam] = (i.sorgu.get("vercel-blob-delegation") ?? "").split(".");
      if (!kapsam || !i.sorgu.get("vercel-blob-signature")) return hata(403, "forbidden");
      const izin = JSON.parse(Buffer.from(kapsam, "base64url").toString("utf8")) as Json;
      if (izin.pathname !== yol) return hata(400, "bad_request", `"pathname" does not match the token payload`);
      if (Number(izin.validUntil) < Date.now()) return hata(403, "forbidden", "Token expired");
      const tur = i.basliklar["x-content-type"] ?? i.basliklar["content-type"];
      if (Array.isArray(izin.allowedContentTypes) && !izin.allowedContentTypes.includes(tur) && i.basliklar["x-mpu-action"] !== "upload" && i.basliklar["x-mpu-action"] !== "complete") {
        return hata(400, "bad_request", `contentType "${String(tur)}" is not allowed`);
      }
      const enBuyuk = Number(izin.maximumSizeInBytes ?? Infinity);
      const yuklenen = [...(this.parcali.get(String(i.basliklar["x-mpu-upload-id"]))?.values() ?? [])].reduce((t, p) => t + p.byteLength, i.govde.byteLength);
      if (yuklenen > enBuyuk) return hata(400, "bad_request", `the file length cannot be greater than ${enBuyuk}`);
      uzerineYaz = [...i.sorgu.entries()].some(([k, v]) => k.toLowerCase().includes("overwrite") && v === "true");
    }
    const tur = String(i.basliklar["x-content-type"] ?? i.basliklar["content-type"] ?? "application/octet-stream");
    if (i.yol === "/mpu") {
      const eylem = i.basliklar["x-mpu-action"];
      if (eylem === "create") {
        const id = randomUUID();
        this.parcali.set(id, new Map());
        return ok({ uploadId: id, key: yol });
      }
      const parcalar = this.parcali.get(String(i.basliklar["x-mpu-upload-id"]));
      if (!parcalar) return hata(404, "not_found");
      if (eylem === "upload") {
        parcalar.set(Number(i.basliklar["x-mpu-part-number"]), i.govde);
        return ok({ etag: `"${parcalar.size}"` });
      }
      if (this.depo.has(yol) && !uzerineYaz) return hata(400, "bad_request", "This blob already exists");
      this.depo.set(yol, { veri: Buffer.concat([...parcalar.entries()].sort((a, b) => a[0] - b[0]).map((p) => p[1])), tur });
      return ok(kayit(yol));
    }
    if (i.yontem === "PUT") {
      if (this.depo.has(yol) && !uzerineYaz) return hata(400, "bad_request", "This blob already exists");
      this.depo.set(yol, { veri: i.govde, tur });
      this.depoKullanilan.add(yol);
      return ok(kayit(yol));
    }
    this.ihlaller.push(`Bilinmeyen Blob isteği: ${i.yontem} ${i.yol}`);
    return hata(404, "not_found");
  }

  private dosya(i: Istek, res: ServerResponse | null): Yanit | null {
    const d = this.depo.get(decodeURIComponent(i.yol.slice(1)));
    if (!res) return null;
    const ortak = { "content-type": d?.tur ?? "text/plain", "accept-ranges": "bytes", "access-control-allow-origin": "*" };
    if (!d) {
      res.writeHead(404, ortak).end("yok");
      return null;
    }
    const m = /^bytes=(\d+)-(\d*)$/.exec(i.basliklar.range ?? "");
    if (!m) {
      res.writeHead(200, { ...ortak, "content-length": d.veri.byteLength }).end(d.veri);
      return null;
    }
    const bas = Number(m[1]);
    const son = Math.min(m[2] ? Number(m[2]) : Infinity, d.veri.byteLength - 1);
    if (bas >= d.veri.byteLength) {
      res.writeHead(416, { ...ortak, "content-range": `bytes */${d.veri.byteLength}` }).end();
      return null;
    }
    const parca = d.veri.subarray(bas, son + 1);
    res.writeHead(206, { ...ortak, "content-length": parca.byteLength, "content-range": `bytes ${bas}-${son}/${d.veri.byteLength}` }).end(parca);
    return null;
  }

  /* ---- Google ve YouTube ---- */

  private googleJeton(i: Istek): Yanit {
    if (i.alan("client_id") !== UYGULAMA.google[0] || i.alan("client_secret") !== UYGULAMA.google[1]) return { durum: 401, veri: { error: "invalid_client" } };
    const ortak = {
      expires_in: 3599,
      scope: "https://www.googleapis.com/auth/youtube",
      token_type: "Bearer",
      ...(this.youtube.yenilemeOmru ? { refresh_token_expires_in: this.youtube.yenilemeOmru } : {}),
    };
    if (i.alan("grant_type") === "refresh_token") {
      if (!this.youtube.yenilemeler.has(i.alan("refresh_token") ?? "")) return { durum: 400, veri: { error: "invalid_grant", error_description: "Token has been expired or revoked." } };
      const yeni = this.no("yt-erisim-");
      this.youtube.gecerliJetonlar.add(yeni);
      return { durum: 200, veri: { access_token: yeni, ...ortak } };
    }
    // Kod, izin ekranındaki meydan okumayı taşır: "kod.<code_challenge>"
    const challenge = (i.alan("code") ?? "").split(".")[1];
    const dogru = createHash("sha256")
      .update(i.alan("code_verifier") ?? "")
      .digest("base64url");
    if (challenge !== dogru) return { durum: 400, veri: { error: "invalid_grant" } };
    this.youtube.gecerliJetonlar.add("yt-erisim");
    return { durum: 200, veri: { access_token: "yt-erisim", refresh_token: "yt-yenileme", ...ortak } };
  }

  private youtubeApi(i: Istek): Yanit {
    const hata = (durum: number, reason: string): Yanit => ({ durum, veri: { error: { code: durum, message: reason, errors: [{ reason }] } } });
    const jeton = (i.basliklar.authorization ?? "").replace("Bearer ", "");
    if (!this.youtube.gecerliJetonlar.has(jeton)) return hata(401, "authError");
    if (i.yol === "/youtube/v3/channels") {
      return {
        durum: 200,
        veri: {
          items: this.youtube.kanallar.map((k) => ({
            id: k.id,
            snippet: { title: k.ad, customUrl: k.kullanici, thumbnails: { default: { url: this.dosyaAdresi("avatar.png") } } },
            contentDetails: { relatedPlaylists: { uploads: `UU_${k.id}` } },
            status: { longUploadsStatus: "allowed" },
          })),
        },
      };
    }
    if (i.yol === "/youtube/v3/playlistItems") {
      return {
        durum: 200,
        veri: {
          items: [...this.youtube.videolar].reverse().map((v) => ({
            snippet: { title: (v.kaynak.snippet as Json).title, publishedAt: v.yayin },
            contentDetails: { videoId: v.id },
          })),
        },
      };
    }
    if (i.yol === "/youtube/v3/videos") {
      const v = this.youtube.videolar.find((x) => x.id === i.sorgu.get("id"));
      return {
        durum: 200,
        veri: {
          items: v
            ? [
                {
                  id: v.id,
                  status: {
                    uploadStatus: this.youtube.yuklemeDurumu,
                    ...(this.youtube.redNedeni ? { rejectionReason: this.youtube.redNedeni } : {}),
                    privacyStatus: this.youtube.zorlaGizlilik ?? (v.kaynak.status as Json).privacyStatus,
                  },
                  statistics: { viewCount: "1234", likeCount: "56", commentCount: "7" },
                  processingDetails: { processingStatus: this.youtube.islemDurumu },
                },
              ]
            : [],
        },
      };
    }
    if (i.yol === "/upload/youtube/v3/videos" && i.yontem === "POST") {
      const boyut = Number(i.basliklar["x-upload-content-length"]);
      if (!boyut) this.ihlaller.push("YouTube: x-upload-content-length yok");
      if (!i.basliklar["x-upload-content-type"]) this.ihlaller.push("YouTube: x-upload-content-type yok");
      const st = i.json.status as Json | undefined;
      if (!st?.privacyStatus) this.ihlaller.push("YouTube: privacyStatus yazılmamış");
      if (typeof st?.selfDeclaredMadeForKids !== "boolean") this.ihlaller.push("YouTube: çocuklara özel bilgisi yazılmamış");
      const baslik = String((i.json.snippet as Json | undefined)?.title ?? "");
      if (!baslik || baslik.length > 100 || /[<>]/.test(baslik)) return hata(400, "invalidTitle");
      const id = this.no("oturum");
      this.youtube.oturumlar.set(id, { id, kaynak: i.json, boyut, veri: Buffer.alloc(0), bitti: null, sorgu: i.sorgu.toString() });
      return { durum: 200, veri: "", basliklar: { location: `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=${id}` } };
    }
    if (i.yol === "/upload/youtube/v3/videos" && i.yontem === "PUT") {
      const o = this.youtube.oturumlar.get(i.sorgu.get("upload_id") ?? "");
      if (!o) return { durum: 404, veri: "Not Found" };
      if (o.bitti) return { durum: 200, veri: o.bitti };
      const aralik = i.basliklar["content-range"] ?? "";
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(aralik);
      if (m) {
        const [bas, son, toplam] = [Number(m[1]), Number(m[2]), Number(m[3])];
        if (toplam !== o.boyut) this.ihlaller.push("YouTube: toplam boyut tutmuyor");
        if (i.govde.byteLength !== son - bas + 1) this.ihlaller.push("YouTube: parça boyu content-range ile tutmuyor");
        if (Number(i.basliklar["content-length"]) !== i.govde.byteLength) this.ihlaller.push("YouTube: content-length yanlış");
        if (son + 1 !== toplam && (son - bas + 1) % (256 * 1024) !== 0) this.ihlaller.push("YouTube: ara parça 256 KB'ın katı değil");
        if (bas === o.veri.byteLength) o.veri = Buffer.concat([o.veri, i.govde]);
        else if (bas > o.veri.byteLength) this.ihlaller.push("YouTube: parça atlandı");
      } else if (aralik !== `bytes */${o.boyut}`) {
        this.ihlaller.push(`YouTube: anlaşılmayan content-range: ${aralik}`);
      }
      if (o.veri.byteLength >= o.boyut) {
        const id = this.no("ytvideo");
        const kaynakDurum = o.kaynak.status as Json;
        o.bitti = { id, status: { uploadStatus: "uploaded", privacyStatus: this.youtube.zorlaGizlilik ?? kaynakDurum.privacyStatus } };
        this.youtube.videolar.push({ id, kaynak: o.kaynak, veri: o.veri, yayin: new Date().toISOString(), sorgu: o.sorgu });
        return { durum: 200, veri: o.bitti };
      }
      return { durum: 308, veri: "", basliklar: o.veri.byteLength ? { range: `bytes=0-${o.veri.byteLength - 1}` } : {} };
    }
    if (i.yol === "/upload/youtube/v3/thumbnails/set" && i.yontem === "POST") {
      const video = this.youtube.videolar.find((x) => x.id === i.sorgu.get("videoId"));
      const tur = String(i.basliklar["content-type"]);
      if (!video) return hata(404, "videoNotFound");
      if (!/^image\/(jpeg|png)$/.test(tur)) this.ihlaller.push(`YouTube: kapak türü geçersiz: ${tur}`);
      if (i.govde.byteLength > 2_000_000) this.ihlaller.push("YouTube: kapak 2 MB'tan büyük");
      if (!this.youtube.kapakIzni) return hata(403, "forbidden");
      this.youtube.kapaklar.set(video.id, { veri: i.govde, tur });
      return { durum: 200, veri: { items: [{}] } };
    }
    this.ihlaller.push(`Bilinmeyen YouTube isteği: ${i.yontem} ${i.yol}`);
    return hata(404, "notFound");
  }

  /* ---- TikTok ---- */

  private tiktokApi(i: Istek): Yanit {
    const ok = (data: Json): Yanit => ({ durum: 200, veri: { data, error: { code: "ok", message: "", log_id: "x" } } });
    const hata = (durum: number, code: string): Yanit => ({ durum, veri: { data: {}, error: { code, message: code, log_id: "x" } } });
    if (i.yol === "/v2/oauth/token/") {
      if (i.alan("client_key") !== UYGULAMA.tiktok[0] || i.alan("client_secret") !== UYGULAMA.tiktok[1]) return { durum: 401, veri: { error: "invalid_client", error_description: "x" } };
      if (i.alan("grant_type") === "refresh_token") {
        if (i.alan("refresh_token") !== this.tiktok.yenileme) return { durum: 400, veri: { error: "invalid_grant", error_description: "Refresh token is invalid" } };
        // TikTok her yenilemede yeni bir yenileme anahtarı verir; eskisi ölür.
        this.tiktok.yenileme = this.no("tt-yenileme-");
      }
      const erisim = this.no("tt-erisim-");
      this.tiktok.gecerliJetonlar.add(erisim);
      return {
        durum: 200,
        veri: { access_token: erisim, expires_in: 86400, open_id: "tt_open_1", refresh_token: this.tiktok.yenileme, refresh_expires_in: 31536000, scope: this.tiktok.kapsam, token_type: "Bearer" },
      };
    }
    if (!this.tiktok.gecerliJetonlar.has((i.basliklar.authorization ?? "").replace("Bearer ", ""))) return hata(401, "access_token_invalid");
    if (i.yol === "/v2/user/info/") return ok({ user: { open_id: "tt_open_1", display_name: "Deneme TikTok", avatar_url: this.dosyaAdresi("avatar.png") } });
    if (i.yol === "/v2/post/publish/creator_info/query/") {
      return ok({ privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"], max_video_post_duration_sec: 600, comment_disabled: false, duet_disabled: false, stitch_disabled: true });
    }
    if (i.yol === "/v2/post/publish/inbox/video/init/" || i.yol === "/v2/post/publish/video/init/") {
      const k = i.json.source_info as Json;
      const [boyut, parca, adet] = [Number(k.video_size), Number(k.chunk_size), Number(k.total_chunk_count)];
      const tek = adet === 1;
      if (k.source !== "FILE_UPLOAD") this.ihlaller.push("TikTok: beklenmeyen kaynak");
      if (tek ? parca !== boyut : parca < 5_000_000 || parca > 64_000_000 || Math.floor(boyut / parca) !== adet) this.ihlaller.push(`TikTok: parça planı geçersiz (${boyut}/${parca}/${adet})`);
      if (this.tiktok.gonderiler.filter((g) => g.tur === "taslak" && g.durum === "SEND_TO_USER_INBOX").length >= 5) return hata(403, "spam_risk_too_many_pending_share");
      const id = `v_inbox_${this.no("")}`;
      this.tiktok.gonderiler.push({
        id,
        tur: i.yol.includes("inbox") ? "taslak" : "dogrudan",
        boyut,
        parca,
        adet,
        veri: Buffer.alloc(0),
        bilgi: (i.json.post_info as Json) ?? {},
        durum: "PROCESSING_UPLOAD",
      });
      return ok({ publish_id: id, upload_url: `https://open-upload.tiktokapis.com/video/?upload_id=${id}&upload_token=abc` });
    }
    if (i.yol === "/v2/post/publish/status/fetch/") {
      const g = this.tiktok.gonderiler.find((x) => x.id === i.json.publish_id);
      if (!g) return hata(400, "invalid_publish_id");
      return {
        durum: 200,
        metin: `{"data":{"status":"${g.durum}","fail_reason":"${this.tiktok.basarisizlik}","uploaded_bytes":${g.veri.byteLength}${g.durum === "PUBLISH_COMPLETE" ? ',"publicaly_available_post_id":[7412345678901234567]' : ""}},"error":{"code":"ok","message":"","log_id":"x"}}`,
        veri: null,
      };
    }
    if (i.yol === "/v2/video/query/") {
      const kimlik = ((i.json.filters as Json).video_ids as string[])[0];
      if (kimlik !== "7412345678901234567") this.ihlaller.push(`TikTok: gönderi numarası bozulmuş: ${String(kimlik)}`);
      return ok({ videos: [{ id: kimlik, share_url: "https://www.tiktok.com/@deneme/video/7412345678901234567", view_count: 500, like_count: 40, comment_count: 3, share_count: 2 }] });
    }
    this.ihlaller.push(`Bilinmeyen TikTok isteği: ${i.yontem} ${i.yol}`);
    return hata(404, "not_found");
  }

  private tiktokYukleme(i: Istek): Yanit {
    const g = this.tiktok.gonderiler.find((x) => x.id === i.sorgu.get("upload_id"));
    if (!g || i.yontem !== "PUT") return { durum: 403, veri: {} };
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(i.basliklar["content-range"] ?? "");
    if (!m) {
      this.ihlaller.push("TikTok: content-range yok");
      return { durum: 400, veri: {} };
    }
    const [bas, son, toplam] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (bas !== g.veri.byteLength) return { durum: 416, veri: {} };
    if (toplam !== g.boyut || i.govde.byteLength !== son - bas + 1) this.ihlaller.push("TikTok: parça boyu tutmuyor");
    if (Number(i.basliklar["content-length"]) !== i.govde.byteLength) this.ihlaller.push("TikTok: content-length yanlış");
    if (i.basliklar.authorization) this.ihlaller.push("TikTok: yükleme adresine jeton gönderildi");
    g.veri = Buffer.concat([g.veri, i.govde]);
    if (g.veri.byteLength === g.boyut) {
      g.durum = this.tiktok.basarisizlik ? "FAILED" : g.tur === "dogrudan" ? "PUBLISH_COMPLETE" : this.tiktok.sonDurum;
      return { durum: 201, veri: {} };
    }
    return { durum: 206, veri: {} };
  }

  /* ---- Meta ---- */

  private metaYetkisi(i: Istek, jeton: string | null): string | null {
    const gecerli = [this.meta.jeton, ...this.meta.sayfalar.map((s) => s.jeton)];
    if (!jeton || !gecerli.includes(jeton)) return "jeton";
    const kanit = createHmac("sha256", UYGULAMA.meta[1]).update(jeton).digest("hex");
    if (i.sunucu !== "rupload.facebook.com" && i.alan("appsecret_proof") !== kanit) this.ihlaller.push(`Meta: imza (appsecret_proof) yanlış: ${i.yol}`);
    return null;
  }

  private graf(i: Istek): Yanit {
    const hata = (durum: number, code: number, message: string, ek: Json = {}): Yanit => ({ durum, veri: { error: { message, type: "OAuthException", code, ...ek } } });
    const yol = i.yol.replace(/^\/v27\.0\//, "");
    if (yol === i.yol) this.ihlaller.push(`Meta: sürüm numarası yok: ${i.yol}`);
    if (yol === "debug_token") {
      if (i.sorgu.get("access_token") !== UYGULAMA.meta.join("|")) return hata(400, 190, "Invalid OAuth access token signature.");
      const gecerli = i.sorgu.get("input_token") === this.meta.jeton;
      return {
        durum: 200,
        veri: { data: { app_id: UYGULAMA.meta[0], type: this.meta.jetonTuru, is_valid: gecerli, expires_at: this.meta.jetonBitis, scopes: this.meta.izinler, granular_scopes: [] } },
      };
    }
    if (yol === "oauth/access_token") {
      if (i.sorgu.get("fb_exchange_token") !== this.meta.jeton || i.sorgu.get("client_secret") !== UYGULAMA.meta[1]) return hata(400, 190, "Invalid token");
      this.meta.jeton = this.no("EAAyeni");
      this.meta.jetonBitis = Math.floor(Date.now() / 1000) + 60 * 86_400;
      return { durum: 200, veri: { access_token: this.meta.jeton, token_type: "bearer", expires_in: 60 * 86_400 } };
    }
    const jeton = i.alan("access_token");
    if (this.metaYetkisi(i, jeton)) return hata(400, 190, "Error validating access token");

    if (yol === "me/accounts") {
      return {
        durum: 200,
        veri: {
          data: this.meta.sayfalar.map((s) => {
            const ig = this.meta.instagram.find((x) => x.sayfa === s.id);
            return {
              id: s.id,
              name: s.ad,
              access_token: s.jeton,
              tasks: s.yetkiler,
              link: `https://www.facebook.com/${s.id}`,
              picture: { data: { url: this.dosyaAdresi("avatar.png") } },
              ...(ig ? { instagram_business_account: { id: ig.id, username: ig.kullanici, name: ig.ad, profile_picture_url: this.dosyaAdresi("avatar.png") } } : {}),
            };
          }),
        },
      };
    }
    if (yol === "me/assigned_instagram_accounts") {
      return { durum: 200, veri: { data: this.meta.instagram.filter((x) => !x.sayfa).map((x) => ({ id: x.id, username: x.kullanici, name: x.ad })) } };
    }
    const [kimlik = "", kenar] = yol.split("/");

    const ig = this.meta.instagram.find((x) => x.id === kimlik);
    if (ig) {
      if (!kenar) return { durum: 200, veri: { id: ig.id, username: ig.kullanici, name: ig.ad } };
      if (kenar === "content_publishing_limit") return { durum: 200, veri: { data: [{ config: { quota_total: 100, quota_duration: 86400 }, quota_usage: this.meta.gonderiler.length }] } };
      if (kenar === "media" && i.yontem === "GET") {
        return {
          durum: 200,
          veri: {
            data: [...this.meta.gonderiler]
              .reverse()
              .filter((g) => g.hesap === kimlik)
              .map((g) => ({ id: g.id, caption: g.metin, timestamp: g.zaman, permalink: `https://www.instagram.com/reel/${g.id}/`, media_product_type: "REELS" })),
          },
        };
      }
      if (kenar === "media") {
        if (i.alan("media_type") !== "REELS") this.ihlaller.push("Instagram: media_type REELS değil");
        const adres = i.alan("video_url");
        if (!adres && i.alan("upload_type") !== "resumable") return hata(400, 100, "video_url required");
        const id = this.no("1790");
        const k: Kapsayici = {
          id,
          hesap: kimlik,
          alanlar: Object.fromEntries(new URLSearchParams(i.govde.toString("utf8"))),
          veri: Buffer.alloc(0),
          kalanSorgu: this.meta.hazirlikSorgusu,
          durum: "IN_PROGRESS",
          aciklama: "",
        };
        if (adres) {
          const d = this.depo.get(adres.replace(this.dosyaAdresi(), ""));
          if (d && this.meta.adrestenCeker) k.veri = d.veri;
          else {
            k.durum = "ERROR";
            k.aciklama = "Error: Media upload has failed with error code 2207052";
          }
        } else k.durum = "BEKLIYOR";
        this.meta.kapsayicilar.set(id, k);
        return { durum: 200, veri: { id } };
      }
      if (kenar === "media_publish") {
        const k = this.meta.kapsayicilar.get(i.alan("creation_id") ?? "");
        if (!k) return hata(400, 100, "Invalid creation id", { error_subcode: 33 });
        if (k.durum !== "FINISHED") return hata(400, 9007, "Media ID is not available", { error_subcode: 2207027 });
        if (!this.meta.durumGecikir) k.durum = "PUBLISHED";
        const g: InstagramGonderisi = { id: this.no("1800"), hesap: kimlik, metin: String(k.alanlar.caption ?? ""), zaman: new Date().toISOString().replace(/\.\d+Z$/, "+0000"), kapsayici: k };
        this.meta.gonderiler.push(g);
        return { durum: 200, veri: { id: g.id } };
      }
    }
    const k = this.meta.kapsayicilar.get(kimlik);
    if (k) {
      if (k.durum === "IN_PROGRESS") {
        if (k.kalanSorgu <= 0) k.durum = "FINISHED";
        k.kalanSorgu -= 1;
      }
      return { durum: 200, veri: { id: k.id, status_code: k.durum === "BEKLIYOR" ? "IN_PROGRESS" : k.durum, status: k.aciklama } };
    }
    const g = this.meta.gonderiler.find((x) => x.id === kimlik);
    if (g) {
      if (kenar === "insights")
        return {
          durum: 200,
          veri: {
            data: [
              { name: "views", total_value: { value: 900 } },
              { name: "likes", values: [{ value: 80 }] },
            ],
          },
        };
      return { durum: 200, veri: { id: g.id, permalink: `https://www.instagram.com/reel/${g.id}/`, like_count: 80, comments_count: 4 } };
    }
    const sayfa = this.meta.sayfalar.find((x) => x.id === kimlik);
    if (sayfa) {
      if (!kenar) return { durum: 200, veri: { id: sayfa.id, name: sayfa.ad, picture: { data: { url: this.dosyaAdresi("avatar.png") } } } };
      if (kenar === "video_reels") {
        if (jeton !== sayfa.jeton) this.ihlaller.push("Facebook: sayfa jetonu yerine başka jeton kullanıldı");
        if (i.alan("upload_phase") === "start") {
          const id = this.no("5500");
          this.meta.videolar.set(id, { id, sayfa: kimlik, tur: "reels", veri: Buffer.alloc(0), boyut: 0, metin: "", yayinSayisi: 0, kalanIsleme: 0, alanlar: {} });
          return { durum: 200, veri: { video_id: id, upload_url: `https://rupload.facebook.com/video-upload/v27.0/${id}` } };
        }
        const v = this.meta.videolar.get(i.alan("video_id") ?? "");
        if (!v || v.veri.byteLength === 0 || v.veri.byteLength !== v.boyut) return hata(400, 6000, "Video not uploaded", { error_subcode: 1363130 });
        if (i.alan("video_state") !== "PUBLISHED") this.ihlaller.push("Facebook: video_state PUBLISHED değil");
        this.facebookYayinla(v, i.alan("description"), i);
        return { durum: 200, veri: { success: true, post_id: `p${v.id}` } };
      }
    }
    const v = this.meta.videolar.get(kimlik);
    if (v) {
      if (kenar === "likes" || kenar === "comments") return { durum: 200, veri: { data: [], summary: { total_count: kenar === "likes" ? 11 : 2 } } };
      const aktarildi = v.boyut > 0 && v.veri.byteLength === v.boyut;
      const isleniyor = v.yayinSayisi > 0 && v.kalanIsleme > 0;
      if (isleniyor) v.kalanIsleme -= 1;
      const ret = v.yayinSayisi > 0 && !isleniyor ? this.meta.geriCeviren : null;
      const yayinda = v.yayinSayisi > 0 && !isleniyor && !ret;
      const neden = { code: 1363008, message: "Resolution too low. Video must have a minimum resolution of 540p." };
      return {
        durum: 200,
        veri: {
          id: v.id,
          permalink_url: yayinda ? `/reel/${v.id}/` : undefined,
          published: yayinda,
          views: 321,
          status: {
            video_status: ret === "belge" ? "processing" : ret ? "error" : yayinda ? "ready" : isleniyor ? "processing" : aktarildi ? "upload_complete" : "uploading",
            uploading_phase: { status: aktarildi ? "complete" : "in_progress", bytes_transferred: v.veri.byteLength },
            processing_phase:
              ret === "belge"
                ? { status: "not_started", error: { message: neden.message } }
                : ret === "isleme"
                  ? { status: "error", errors: [neden] }
                  : { status: yayinda || ret ? "complete" : isleniyor ? "in_progress" : "not_started" },
            publishing_phase: ret === "yayin" ? { status: "error", errors: [neden] } : { status: yayinda ? "complete" : "not_started", ...(yayinda ? { publish_status: "published" } : {}) },
          },
        },
      };
    }
    this.ihlaller.push(`Bilinmeyen Meta isteği: ${i.yontem} ${i.yol}`);
    return hata(400, 100, "Unsupported request", { error_subcode: 33 });
  }

  private facebookVideo(i: Istek): Yanit {
    const cok = (i.basliklar["content-type"] ?? "").startsWith("multipart/form-data");
    const alan = cok ? cokParcali(i) : { metin: (ad: string) => i.alan(ad), dosya: () => null };
    const m = /^\/v27\.0\/(\w+)\/videos$/.exec(i.yol);
    const sayfa = this.meta.sayfalar.find((s) => s.id === m?.[1]);
    if (!sayfa) return { durum: 400, veri: { error: { code: 100, message: "Unknown page" } } };
    if (alan.metin("access_token") !== sayfa.jeton) return { durum: 400, veri: { error: { code: 190, message: "Bad token" } } };
    const kanit = createHmac("sha256", UYGULAMA.meta[1]).update(sayfa.jeton).digest("hex");
    if (alan.metin("appsecret_proof") !== kanit) this.ihlaller.push("Facebook video: imza yanlış");
    const PARCA = 5 * 1024 * 1024;
    const asama = alan.metin("upload_phase");
    if (asama === "start") {
      const id = this.no("6600");
      const oturum = this.no("oturum");
      const boyut = Number(alan.metin("file_size"));
      this.meta.videolar.set(id, { id, sayfa: sayfa.id, tur: "video", veri: Buffer.alloc(0), boyut, metin: "", yayinSayisi: 0, kalanIsleme: 0, alanlar: {} });
      this.meta.oturumlar.set(oturum, id);
      return { durum: 200, veri: { video_id: id, upload_session_id: oturum, start_offset: "0", end_offset: String(Math.min(PARCA, boyut)) } };
    }
    const v = this.meta.videolar.get(this.meta.oturumlar.get(alan.metin("upload_session_id") ?? "") ?? "");
    if (!v) return { durum: 400, veri: { error: { code: 100, message: "Unknown session" } } };
    if (asama === "transfer") {
      const bas = Number(alan.metin("start_offset"));
      const parca = alan.dosya();
      if (bas !== v.veri.byteLength) {
        return {
          durum: 400,
          veri: { error: { code: 6001, error_subcode: 1363037, message: "Wrong offset", error_data: { start_offset: v.veri.byteLength, end_offset: Math.min(v.veri.byteLength + PARCA, v.boyut) } } },
        };
      }
      if (!parca || parca.byteLength > PARCA) this.ihlaller.push("Facebook video: istenen parçadan büyük gönderildi");
      v.veri = Buffer.concat([v.veri, parca ?? Buffer.alloc(0)]);
      return { durum: 200, veri: { start_offset: String(v.veri.byteLength), end_offset: String(Math.min(v.veri.byteLength + PARCA, v.boyut)) } };
    }
    if (v.veri.byteLength !== v.boyut) return { durum: 400, veri: { error: { code: 6000, message: "Incomplete" } } };
    this.facebookYayinla(v, alan.metin("description"), i);
    return { durum: 200, veri: { success: true } };
  }

  private facebookYayinla(v: FacebookVideosu, metin: string | null, i: Istek): void {
    if (this.meta.bosTamam > 0) {
      this.meta.bosTamam -= 1;
      return;
    }
    v.yayinSayisi += 1;
    v.kalanIsleme = this.meta.islemeSorgusu;
    v.metin = metin ?? "";
    v.alanlar = Object.fromEntries(new URLSearchParams(i.govde.toString("utf8")));
  }

  private metaYukleme(i: Istek): Yanit {
    const jeton = (i.basliklar.authorization ?? "").replace("OAuth ", "");
    if (this.metaYetkisi(i, jeton)) return { durum: 401, veri: { error: { code: 190, message: "Bad token" } } };
    const boyut = Number(i.basliklar.file_size);
    const bas = Number(i.basliklar.offset);
    if (!Number.isFinite(boyut) || !Number.isFinite(bas)) this.ihlaller.push("Meta yükleme: offset/file_size yok");
    if (Number(i.basliklar["content-length"]) !== i.govde.byteLength || bas + i.govde.byteLength !== boyut) this.ihlaller.push("Meta yükleme: boyut tutmuyor");
    const kimlik = i.yol.split("/").at(-1)!;
    const k = this.meta.kapsayicilar.get(kimlik);
    const v = this.meta.videolar.get(kimlik);
    if (k) {
      k.veri = Buffer.concat([k.veri.subarray(0, bas), i.govde]);
      k.durum = "IN_PROGRESS";
    } else if (v) {
      v.boyut = boyut;
      if (bas !== v.veri.byteLength) this.ihlaller.push("Facebook Reels: yanlış yerden devam edildi");
      v.veri = Buffer.concat([v.veri.subarray(0, bas), i.govde]);
    } else return { durum: 404, veri: {} };
    return { durum: 200, veri: { success: true } };
  }
}

type Yanit = { durum: number; veri: unknown; metin?: string; basliklar?: Record<string, string> };

function gonder(res: ServerResponse, durum: number, veri: unknown, basliklar: Record<string, string> = {}): void {
  const metin = typeof veri === "string" ? veri : JSON.stringify(veri);
  res.writeHead(durum, { "content-type": "application/json", ...basliklar }).end(durum === 308 ? undefined : metin);
}

/** Basit çok parçalı form çözücü: testlerde tek dosya alanı var. */
function cokParcali(i: Istek) {
  const sinir = /boundary=(.+)$/.exec(i.basliklar["content-type"] ?? "")?.[1] ?? "";
  const alanlar = new Map<string, string>();
  let dosya: Buffer | null = null;
  const ayrac = Buffer.from(`--${sinir}`);
  let konum = i.govde.indexOf(ayrac);
  while (konum >= 0) {
    const sonraki = i.govde.indexOf(ayrac, konum + ayrac.length);
    if (sonraki < 0) break;
    const parca = i.govde.subarray(konum + ayrac.length + 2, sonraki - 2);
    const bolme = parca.indexOf("\r\n\r\n");
    const baslik = parca.subarray(0, bolme).toString("utf8");
    const govde = parca.subarray(bolme + 4);
    const ad = /name="([^"]+)"/.exec(baslik)?.[1] ?? "";
    if (/filename=/.test(baslik)) dosya = Buffer.from(govde);
    else alanlar.set(ad, govde.toString("utf8"));
    konum = sonraki;
  }
  return { metin: (ad: string) => alanlar.get(ad) ?? null, dosya: () => dosya };
}
