/** Bağlantı kurulamadığını anlatan kodlar: ağ hataları ve PostgreSQL'in "içeri alamıyorum" yanıtları. */
const KODLAR = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "3D000",
  "28000",
  "28P01",
  "53300",
  "57P01",
  "57P03",
  "08001",
  "08003",
  "08004",
  "08006",
]);
const MESAJLAR =
  /timeout exceeded when trying to connect|connection terminated|compute time quota|endpoint (is disabled|could not be found)|password authentication failed|does not support SSL|self[- ]signed certificate/i;

/** Sorgunun kendisi değil, veritabanına ulaşmak mı başarısız? Hata zincirindeki asıl nedene bakılır. */
export function veritabaniArizasiMi(hata: unknown): boolean {
  for (let h = hata, i = 0; h instanceof Error && i < 6; h = h.cause, i++) {
    if (h.message === "fetch failed") return false; // Ulaşılamayan başka bir sunucudur.
    const { code } = h as { code?: unknown };
    if ((typeof code === "string" && KODLAR.has(code)) || MESAJLAR.test(h.message)) return true;
  }
  return false;
}
