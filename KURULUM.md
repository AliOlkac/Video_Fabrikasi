# Kurulum rehberi

Paneli kendi Vercel hesabında canlıya almak için gereken her şey burada. Kod bilgisi gerekmez. Adımları sırayla izle.

**Hazırda olması gerekenler**

- Bu deponun bulunduğu GitHub hesabın
- Vercel hesabı (ücretsiz Hobby planı yeter, GitHub hesabınla girebilirsin)
- Claude hesabın
- YouTube kanalını yöneten Google hesabı (iki adımlı doğrulama açık olmalı, Google uygulama açarken bunu istiyor)
- Instagram ve Facebook için sayfalarını yöneten Facebook hesabı. Meta ilk seferde seni geliştirici olarak kaydeder ve telefonunu doğrular; ücretsizdir.

---

## 1. Projeyi Vercel'e al

1. [vercel.com/new](https://vercel.com/new) sayfasını aç, GitHub hesabını bağla.
2. Listede **Video_Fabrikasi** deposunu bul ve **Import** de. Görünmüyorsa **Adjust GitHub App Permissions** bağlantısından bu depoya erişim ver.
3. Hiçbir ayarı değiştirmeden **Deploy** de.

Kurulum bitince panelin adresi oluşur. Adresi aç: **Kurulum bitmek üzere** sayfası seni karşılar. Eksik olanları sırayla gösterir ve her adımda Vercel'in doğru sayfasını açan bir düğme verir. Sıradaki iki bölüm bu sayfadaki adımların ayrıntılı hâlidir.

## 2. Veritabanını ve video deposunu ekle

Vercel'de projenin sayfasında **Storage** sekmesini aç.

**Veritabanı**

1. **Create Database** de, **Neon** seç.
2. Bölge olarak **Frankfurt**, plan olarak **Free** seç.
3. **Auth** seçeneği açıksa kapat. Bağlantı adı ya da ön ek soran alanı **boş bırak**.
4. Projene bağla (**Connect Project**).

**Video deposu**

1. Yine **Create Database** de, bu kez **Blob** seç.
2. Erişim için **Public**, bölge için **Frankfurt** seç. Bu ikisi sonradan değiştirilemez.
3. Projene bağla.

> Depo neden Public? Instagram videoyu bu depodan kendisi okuyor. Dosyaların adresleri uzun ve rastgeledir, hiçbir yerde listelenmez.

## 3. İki gizli bilgiyi yaz

Vercel'de **Settings > Environment Variables** sayfasını aç ve şu ikisini ekle:

| Ad              | Değer                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `PANEL_SIFRESI` | Panele girerken yazacağın şifre. En az 10 karakter; adın, doğum yılın gibi tahmin edilebilir bir şey olmasın. |
| `GIZLI_ANAHTAR` | En az 32 karakterlik rastgele bir metin. Panelin açılış sayfasındaki **Benim için üret** düğmesi hazır verir. |

`GIZLI_ANAHTAR` hesaplarının izinlerini şifreler. **Şifre yöneticine kaydet ve bir daha değiştirme.** Değişirse panel izinleri açamaz: platform bilgilerini yeniden girmen ve YouTube, Instagram, Facebook hesaplarını yeniden bağlaman gerekir. Videoların ve paylaşımların durur.

İstersen `CRON_SECRET` adında üçüncü bir rastgele metin de ekleyebilirsin. Günlük kontrol adresini yabancıların çağırmasını önler; eklemesen de panel çalışır.

Son olarak **Deployments** sayfasında en üstteki kurulumun yanındaki üç noktaya bas ve **Redeploy** de. Yeni ayarlar ancak bundan sonra geçerli olur.

## 4. Panele gir

Panelin adresi, proje sayfasında **Domains** altında yazan kısa `….vercel.app` adresidir. Aç, şifreni yaz.

- Telefonunda tarayıcı menüsünden **Ana ekrana ekle** dersen uygulama gibi açılır.
- Rastgele harfler içeren uzun adresler tek bir kuruluma aittir ve Vercel girişi ister. Onları kullanma.
- **Ayarlar** sayfasındaki **Gizlilik sayfasındaki bilgilerin** bölümüne adını ve e-posta adresini yaz. Google ve Meta, herkese açık gizlilik sayfanda bir iletişim bilgisi görmek istiyor.
- Kendi alan adını kullanacaksan **hesaplarını bağlamadan önce** ekle (**Settings > Domains**), panele o adresten gir ve **Ayarlar > Panel** bölümündeki adresi de onunla değiştir. Adres sonradan değişirse Google'daki, Meta'daki ve Claude'daki adresleri de yenilemen gerekir.

## 5. Hesaplarını ekle

Panelde **Hesaplar** sayfasını aç ve platformu seç. Panel seni o platformun adımlarına götürür. Kopyalanacak her değerin yanında kopyalama düğmesi var.

| Platform              | Bir kez yapılacak                                       | Yayın nasıl çıkar                                                                       |
| --------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| TikTok                | Yok. Kullanıcı adını yaz.                               | Saati gelince video ve metin Masa'da seni bekler, TikTok uygulamasından sen paylaşırsın |
| YouTube               | Google'da ücretsiz bir uygulama açmak                   | Kendiliğinden                                                                           |
| Instagram ve Facebook | Meta'da ücretsiz bir uygulama açmak (ikisini de kapsar) | Kendiliğinden                                                                           |

Bilmen iyi olur:

- Panel telefonuna bildirim göndermez. Onay bekleyenleri ve sıradaki işleri görmek için paneli açman gerekir.
- Kurulum platform başına bir kezdir. İkinci ve üçüncü kanalı eklemek yalnızca izin vermek ya da listeden seçmektir.
- Kurulumda takılırsan hesabı **kullanıcı adıyla** ekleyip hemen çalışmaya başla. Kurulumu bitirip aynı hesabı bağladığında kayıt kendiliğinden otomatiğe döner.
- Kişisel Facebook profiline ve kişisel Instagram hesabına dışarıdan yayın yapılamaz. Facebook'ta sayfa, Instagram'da profesyonel hesap gerekir.

## 6. Claude'u bağla

1. Panelde **Claude** sayfasını aç, **Claude'da aç** düğmesine bas.
2. Claude'da açılan pencerede **Add**, sonra **Connect** de.
3. Panel açılıp izin soracak: **İzin ver**.

Bağlantı aynı Claude hesabıyla web'de, masaüstünde ve telefonda çalışır. Ücretsiz Claude planında yalnızca bir özel bağlantı eklenebiliyor.

Yeni bir sohbet açıp dene:

> Video Fabrikası panelimin durumuna bak, bugün ne yapmam gerekiyor?

Claude'un yapabildikleri ve yapamadıkları aynı sayfada yazıyor. Kısaca: her şeyi hazırlar, **yayın kararını sen verirsin**.

## 7. İlk paylaşımlarını kontrol et

Her platformda ilk yayını kısa bir videoyla dene. Çıkınca bağlantısını **gizli pencerede**, yani giriş yapmadan aç:

- **YouTube:** Video herkese açık mı?
- **Instagram ve Facebook:** Paylaşım görünüyor mu? Yalnızca sen görüyorsan Meta uygulaman yayında değildir. **Kurulum > Instagram ve Facebook** sayfasının 6. adımına dön.

---

## Bilmende yarar olan sınırlar

**Vercel'in ücretsiz planı**

- Video deposu 1 GB, aylık indirme 10 GB. Sınırlardan biri aşılırsa Vercel depoyu 30 gün kapatıyor ve dosya silmek bunu açmıyor. Panel bu yüzden sığmayan videoyu almaz, her yerde yayınlanmış videoların dosyasını da 7 gün sonra siler.
- Her yayın videoyu depodan bir kez okur: 50 MB'lık video üç hesapta çıkarsa 150 MB eder. Panel bunun toplamını **Ayarlar > Video deposu** bölümünde gösterir ve 7 GB'ı geçince Masa'da uyarır. Panelde izlediğin videolar da Vercel'in sayısına eklenir ama panel onları ölçemez.
- Ücretsiz plan kişisel ve ticari olmayan kullanım içindir. Panelden para kazanmaya başlarsan Pro plana (aylık 20 dolar) geçmen gerekir.

**Platformlar**

- **TikTok**, kişinin kendi hesabı için yaptığı uygulamalara herkese açık paylaşım izni vermiyor. Bu yüzden son dokunuş sende.
- **YouTube** bir günde proje başına 100 yüklemeye izin veriyor.
- **Instagram** Reels en fazla 15 dakika ve 300 MB, **Facebook** Reels en fazla 90 saniye olabiliyor. Panel uymayan videoyu yayından önce söyler.

## Sorun çıkarsa

Önce panelde **Kurulum** sayfasına bak. Eksik olanın yanında ne yapacağın yazar.

| Ne oluyor?                                  | Ne yapmalı?                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Kurulum bitmek üzere" yazıyor              | Listelenen eksikleri ekle, sonra **Redeploy** de. Redeploy yapılmadan yeni ayarlar görülmez.                                                                                                                                                                                                                           |
| Panel yerine Vercel girişi açılıyor         | Uzun, geçici adresi açmışsındır. **Domains** altındaki kısa adresi kullan. Kısa adreste de oluyorsa **Settings > Deployment Protection** bölümünde **Standard Protection** seçili olmalı.                                                                                                                              |
| Google "redirect_uri_mismatch" diyor        | Google'daki **Authorized redirect URI** paneldekiyle harfi harfine aynı değil. **Kurulum > YouTube** sayfasındaki adresi yeniden kopyala.                                                                                                                                                                              |
| YouTube izni her hafta düşüyor              | Google uygulaman deneme durumunda kalmış. Google'da **Publish app** de (**Kurulum > YouTube**, 5. adım), sonra kanalı panelden bir kez yeniden bağla.                                                                                                                                                                  |
| Claude panele bağlanamıyor                  | Adres kısa panel adresi olmalı ve sonunda `/mcp` bulunmalı. Adres yanlışsa bağlantıyı Claude'dan silip yeniden ekle; sonradan düzeltilemiyor.                                                                                                                                                                          |
| Claude her işlemde izin istiyor             | Claude'da **Customize > Connectors > Video Fabrikası > Permissions** bölümünde araçları **Always allow** yap. Yayın yine senin onayına bağlı kalır.                                                                                                                                                                    |
| Claude hazırladığı videoyu panele koyamıyor | Panelde **Claude** sayfasındaki "Claude kendi hazırladığı videoyu yükleyemiyorsa" bölümüne bak. O olmazsa videoyu **Videolar** sayfasından sen yükle, gerisini Claude yapar.                                                                                                                                           |
| Saati geldi, yayın çıkmadı                  | Paylaşımı aç, nedeni orada yazar. Her paylaşımda oluyorsa **Kurulum** sayfasındaki "Zamanlı yayın" satırına bak: Vercel'de **Settings > Environment Variables** altında **Enable access to System Environment Variables** (bazı hesaplarda adı **Automatically expose System Environment Variables**) işaretli olmalı. |
| "Çok fazla deneme yapıldı" yazıyor          | 15 dakika bekle. Şifreni hatırlamıyorsan alttaki satıra bak.                                                                                                                                                                                                                                                           |
| Şifreni unuttun                             | Vercel'de `PANEL_SIFRESI` değerini değiştir, **Redeploy** de. Bütün cihazlarda yeniden giriş istenir, hesapların ve Claude bağlantın yerinde kalır.                                                                                                                                                                    |

## Güncelleme

Depoya yeni bir sürüm gönderildiğinde Vercel paneli kendiliğinden yeniler. Hesapların, videoların ve planladığın paylaşımlar etkilenmez.

Güncelleme Claude'a yeni bir yetenek getirdiyse Claude'da bağlantının yanındaki üç noktadan **Refresh tools list** de.
