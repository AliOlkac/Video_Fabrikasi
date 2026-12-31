/**
 * MP4/MOV dosyasının süresini ve ekran boyutunu okur.
 *
 * Bilgi dosyanın "moov" bölümünde durur; bu bölüm başta da sonda da olabilir.
 * Yalnızca başlıklar ve moov indirilir, videonun kendisi okunmaz.
 */

export type VideoBilgisi = { sureSn: number | null; genislik: number | null; yukseklik: number | null };

export type ParcaOkuyucu = (bas: number, son: number) => Promise<Uint8Array>;

const EN_BUYUK_MOOV = 64 * 1024 * 1024;

export class Mp4Degil extends Error {
  constructor() {
    super("Dosya geçerli bir MP4 ya da MOV videosu değil.");
    this.name = "Mp4Degil";
  }
}

const metin = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
const gorunum = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export async function mp4Bilgisi(boyut: number, oku: ParcaOkuyucu): Promise<VideoBilgisi> {
  let konum = 0;
  let ilk = true;
  // En dış katmandaki kutular tek tek atlanır; kutu sayısı bozuk dosyada sınırlanır.
  for (let i = 0; i < 1000 && konum + 8 <= boyut; i++) {
    const bas = await oku(konum, Math.min(konum + 15, boyut - 1));
    if (bas.byteLength < 8) break;
    const g = gorunum(bas);
    let kutu = g.getUint32(0);
    const tur = metin(bas, 4);
    let baslik = 8;
    if (kutu === 1) {
      if (bas.byteLength < 16) break;
      kutu = Number(g.getBigUint64(8));
      baslik = 16;
    } else if (kutu === 0) {
      kutu = boyut - konum;
    }
    if (ilk && !["ftyp", "moov", "mdat", "free", "skip", "wide", "styp", "pnot"].includes(tur)) throw new Mp4Degil();
    ilk = false;
    if (kutu < baslik) throw new Mp4Degil();
    if (tur === "moov") {
      if (kutu > EN_BUYUK_MOOV) return { sureSn: null, genislik: null, yukseklik: null };
      const govde = await oku(konum + baslik, Math.min(konum + kutu, boyut) - 1);
      return moovCoz(govde);
    }
    konum += kutu;
  }
  throw new Mp4Degil();
}

function* kutular(b: Uint8Array): Generator<{ tur: string; govde: Uint8Array }> {
  let i = 0;
  const g = gorunum(b);
  while (i + 8 <= b.byteLength) {
    let boy = g.getUint32(i);
    let baslik = 8;
    if (boy === 1 && i + 16 <= b.byteLength) {
      boy = Number(g.getBigUint64(i + 8));
      baslik = 16;
    } else if (boy === 0) {
      boy = b.byteLength - i;
    }
    if (boy < baslik || i + boy > b.byteLength) return;
    yield { tur: metin(b, i + 4), govde: b.subarray(i + baslik, i + boy) };
    i += boy;
  }
}

function moovCoz(moov: Uint8Array): VideoBilgisi {
  let sureSn: number | null = null;
  let ekran: { genislik: number; yukseklik: number } | null = null;
  for (const kutu of kutular(moov)) {
    if (kutu.tur === "mvhd") sureSn = sureOku(kutu.govde);
    if (kutu.tur === "trak" && !ekran) ekran = izBoyutu(kutu.govde);
  }
  return { sureSn, genislik: ekran?.genislik ?? null, yukseklik: ekran?.yukseklik ?? null };
}

function sureOku(b: Uint8Array): number | null {
  const g = gorunum(b);
  const surum = b[0];
  if (b.byteLength < (surum === 1 ? 32 : 20)) return null;
  const olcek = g.getUint32(surum === 1 ? 20 : 12);
  const sure = surum === 1 ? Number(g.getBigUint64(24)) : g.getUint32(16);
  if (!olcek || !sure || sure === 0xffffffff) return null;
  return Math.round((sure / olcek) * 100) / 100;
}

/** Yalnızca görüntü izinin boyutu. Telefon videolarındaki döndürme bilgisi hesaba katılır. */
function izBoyutu(trak: Uint8Array): { genislik: number; yukseklik: number } | null {
  let tkhd: Uint8Array | null = null;
  let goruntu = false;
  for (const kutu of kutular(trak)) {
    if (kutu.tur === "tkhd") tkhd = kutu.govde;
    if (kutu.tur === "mdia") {
      for (const ic of kutular(kutu.govde)) {
        if (ic.tur === "hdlr" && ic.govde.byteLength >= 12) goruntu = metin(ic.govde, 8) === "vide";
      }
    }
  }
  if (!tkhd || !goruntu) return null;
  const matris = tkhd[0] === 1 ? 52 : 40;
  if (tkhd.byteLength < matris + 44) return null;
  const g = gorunum(tkhd);
  const genislik = Math.round(g.getUint32(matris + 36) / 65536);
  const yukseklik = Math.round(g.getUint32(matris + 40) / 65536);
  if (!genislik || !yukseklik) return null;
  const donuk = g.getInt32(matris) === 0 && g.getInt32(matris + 4) !== 0;
  return donuk ? { genislik: yukseklik, yukseklik: genislik } : { genislik, yukseklik };
}
