/** İzin ekranında ve Claude sayfasında aynı sözlerle anlatılır. */
export const CLAUDE_YAPABILIR = [
  "Panele video eklemek, videonun karelerine bakmak",
  "Başlık, açıklama ve etiket yazmak, saat önermek",
  "Paylaşımı senin onayına göndermek, istediğin düzeltmeyi yapmak",
  "Yayın takvimini, sonuçları ve izlenme sayılarını okumak",
] as const;

export const CLAUDE_YAPAMAZ = [
  "Onay istenen markalarda onayın olmadan yayınlamak",
  "Onay kuralını değiştirmek",
  "Hesap bağlamak ya da kaldırmak, video silmek",
  "Şifreni ve hesaplarının izin anahtarlarını görmek",
] as const;
