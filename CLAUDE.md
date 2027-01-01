@AGENTS.md

# Video Fabrikası: çalışma kuralları

Sahibi yazılımcı değil, bir video üreticisi. Onunla Türkçe konuş. Depo herkese açık: gerçek anahtar, e-posta, kişisel bilgi hiçbir dosyaya ve commit mesajına girmez.

## Değişmeyecek ilkeler

- **Onaysız yayın yok.** MCP araçları onay veremez, onay kuralını değiştiremez, hesap bağlayamaz ya da markaya atayamaz, video silemez. Onay `paylasimlar.surum` değerine bağlıdır; Claude'un her değişikliği onayı düşürür.
- **İki kez yayın yok.** Platformun videoyu alıp almadığı bilinmiyorsa kendiliğinden yeniden denenmez, sahibine sorulur.
- **Doğrunun yeri veritabanı.** Workflow yalnızca saatinde uyandırır; kaçan işi `lib/yayin/supur.ts` toparlar.
- **Sahibine teknik hata gösterilmez.** Gösterilebilecek metinler `AcikHata` türevidir (`IsKurali`, `SurumDegisti`); gerisi `gosterilecekHata` ile kodlu genel bir cümleye döner ve ne yapılacağını söyler.
- **Jetonlar şifreli durur**, tarayıcıya, MCP yanıtına ve günlüğe yazılmaz.
- Panel tek kişiliktir. Çok kullanıcılı yapıya ancak sahibi isterse geçilir.

## Kod düzeni

- Kod, veritabanı ve MCP adları Türkçe ve ASCII (`paylasimOnayla`), yorumlar ve arayüz tam Türkçe.
- Her sayfanın ve her sunucu eyleminin ilk işi `yoneticiGerekli()` / `eylem(...)` ile oturumu denetlemektir. Yeni sayfa kendi `loading.tsx` dosyasını ister.
- Çerez, istek ve veritabanı okuması `Suspense` altında olur (`cacheComponents` açık).
- Workflow adımlarının ve testlerin içe aktardığı dosyalarda `server-only` kullanma.
- Şema değişikliği `lib/db/gocler.ts` dosyasına **yeni** bir adım olarak eklenir; canlıda çalışmış bir adım değiştirilmez.
- Platform kuralları (uzunluk, süre, boyut, etiket sayısı) `lib/platformlar/` altında, kaynağıyla birlikte durur. Değiştirmeden önce platformun güncel belgesine bak.
- Dosya deposuna yalnızca `lib/depo.ts` üzerinden erişilir.
- Dışarıdan gelen adres `lib/guvenlik/guvenli-indir.ts` olmadan indirilmez.

## Arayüz

- Çok okunaklı: gövde 17 px, en küçük yazı 15 px, dokunma alanı en az 44 px. Açık ve koyu temada, telefonda ve masaüstünde bak.
- Sarı yalnızca sahibinden karar bekleyen şeyler içindir.
- Renk, köşe ve yazı ölçüleri `app/globals.css` içindeki değişkenlerden gelir.
- Sahibine "sen" diye seslen; kısa, somut cümle kur, terim yerine işi anlat.

## Bitirmeden önce

```bash
npm run denetle
```

Tipleri, kod kurallarını, biçimi ve testleri birlikte denetler. Biçim hatasını `npx prettier --write <dosya>` düzeltir.

Testler için PostgreSQL gerekir (`TEST_VERITABANI`). Platformlar `testler/sahte/dunya.ts` ile taklit edilir; gerçek hesaplara deneme isteği gönderme. Kurulumu etkileyen her değişiklikte `KURULUM.md` dosyasını da güncelle.
