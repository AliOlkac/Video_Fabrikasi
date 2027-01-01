# Video Fabrikası

Videoları YouTube, TikTok, Instagram ve Facebook'ta yayınlayan kişisel yönetim paneli. Claude panele MCP ile bağlanır: videoyu ekler, her platform için başlık, açıklama ve etiket yazar, saat önerir. Sahibi onaylar, panel yayınlar.

**Kurmak için:** [KURULUM.md](KURULUM.md)

## Nasıl çalışır?

1. Video panele gelir: tarayıcıdan yüklenir ya da Claude ekler.
2. Claude markanın yazım rehberine göre her hesap için ayrı metin hazırlar ve onaya gönderir.
3. Sahibi panelde videoyu izler, metni okur; onaylar, düzeltir ya da notla geri gönderir.
4. Saati gelince panel videoyu YouTube, Instagram ve Facebook'a kendisi yükler. TikTok'ta video ve metni sahibinin önüne getirir, paylaşımı sahibi yapar.
5. İzlenme sayıları panele döner, Claude sonraki videoları buna göre önerir.

Claude onay veremez, onay kuralını değiştiremez, hesap bağlayamaz ve video silemez. Onay, sahibinin gördüğü sürüme bağlıdır: sonradan değişen paylaşım yeniden onay ister.

## Geliştirme

Next.js 16 (App Router), React 19, PostgreSQL (Drizzle), Vercel Blob, [Workflow](https://www.npmjs.com/package/workflow), Tailwind CSS 4.

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Bütün denetimler (tipler, kod kuralları, biçim ve testler):

```bash
npm run denetle
```

Testler gerçek bir PostgreSQL ister; adresi `TEST_VERITABANI` ile verilir ve her test dosyası kendi geçici veritabanını açıp siler. Platformların yerine `testler/sahte/dunya.ts` geçer, hiçbir test dışarıya istek göndermez.

| Klasör             | İçinde ne var                                                        |
| ------------------ | -------------------------------------------------------------------- |
| `app/`             | Sayfalar, MCP ucu (`/mcp`), Claude girişi (`/oauth`), günlük kontrol |
| `bilesenler/`      | Arayüz parçaları                                                     |
| `lib/`             | İş kuralları: paylaşımlar, onay, videolar, hesaplar                  |
| `lib/platformlar/` | YouTube, TikTok, Instagram ve Facebook'a bağlanma ve yayınlama       |
| `lib/yayin/`       | Yayın motoru: zamanlama, yeniden deneme, yarım kalanı toparlama      |
| `lib/mcp/`         | Claude'un kullandığı araçlar ve giriş jetonları                      |
| `testler/`         | Testler ve taklit platformlar                                        |

Projede çalışırken uyulacak kurallar [CLAUDE.md](CLAUDE.md) dosyasında.
