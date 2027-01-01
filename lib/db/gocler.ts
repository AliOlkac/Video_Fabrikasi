/**
 * Veritabanı kurulum adımları. Panel ilk açıldığında sırayla ve bir kez çalışır.
 *
 * Kural: yayınlanmış bir adım bir daha değiştirilmez, sona yenisi eklenir.
 * Eski sürüm birkaç dakika daha çalışabileceği için yeni adımlar mevcut
 * sütunları silmez ya da yeniden adlandırmaz.
 */
export const GOCLER: { no: number; ad: string; sql: string }[] = [
  {
    no: 1,
    ad: "ilk kurulum",
    sql: `
create table ayarlar (
  anahtar text primary key,
  deger jsonb not null,
  guncellendi timestamptz not null default now()
);

create table uygulamalar (
  platform text primary key,
  istemci_kimligi text not null,
  istemci_sirri text not null,
  secenekler jsonb not null default '{}'::jsonb,
  guncellendi timestamptz not null default now()
);

create table markalar (
  id text primary key,
  ad text not null,
  renk text not null,
  sira integer not null default 0,
  onay_gerekli boolean not null default true,
  rehber jsonb not null default '{}'::jsonb,
  varsayilan jsonb not null default '{}'::jsonb,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);

create table hesaplar (
  id text primary key,
  platform text not null check (platform in ('youtube','tiktok','instagram','facebook')),
  harici_kimlik text not null,
  ad text not null,
  kullanici_adi text,
  resim_url text,
  marka_id text references markalar(id) on delete set null,
  baglanti_turu text not null default 'api' check (baglanti_turu in ('api','elle')),
  erisim text,
  erisim_bitis timestamptz,
  yenileme text,
  yenileme_bitis timestamptz,
  kapsamlar text[] not null default '{}',
  bilgi jsonb not null default '{}'::jsonb,
  durum text not null default 'bagli' check (durum in ('bagli','yeniden_bagla','kapali')),
  durum_notu text,
  son_kontrol timestamptz,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);
create unique index hesaplar_platform_harici on hesaplar (platform, harici_kimlik);

create table videolar (
  id text primary key,
  ad text not null,
  notlar text not null default '',
  dosya_url text,
  dosya_yolu text,
  boyut bigint,
  tur text,
  sure_sn real,
  genislik integer,
  yukseklik integer,
  kapak_url text,
  kapak_yolu text,
  kareler_url text,
  kareler_yolu text,
  marka_id text references markalar(id) on delete set null,
  durum text not null check (durum in ('yukleniyor','hazir','hata','temizlendi')),
  hata text,
  kaynak text not null check (kaynak in ('panel','claude')),
  yukleme_bitis timestamptz,
  temizlendi timestamptz,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);
create index videolar_olusturuldu on videolar (olusturuldu desc);

create table paylasimlar (
  id text primary key,
  video_id text not null references videolar(id),
  marka_id text references markalar(id) on delete set null,
  ad text not null,
  durum text not null check (durum in ('taslak','onay_bekliyor','duzeltme','onaylandi','iptal')),
  zaman timestamptz,
  surum integer not null default 1,
  kurulan_surum integer,
  claude_notu text,
  yonetici_notu text,
  olusturan text not null check (olusturan in ('panel','claude')),
  onaylandi timestamptz,
  onaylayan text check (onaylayan in ('yonetici','marka_kurali')),
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);
create index paylasimlar_durum_zaman on paylasimlar (durum, zaman);
create index paylasimlar_video on paylasimlar (video_id);

create table hedefler (
  id text primary key,
  paylasim_id text not null references paylasimlar(id) on delete cascade,
  hesap_id text not null references hesaplar(id),
  platform text not null check (platform in ('youtube','tiktok','instagram','facebook')),
  baslik text not null default '',
  aciklama text not null default '',
  etiketler text[] not null default '{}',
  ayarlar jsonb not null default '{}'::jsonb,
  durum text not null default 'bekliyor'
    check (durum in ('bekliyor','yayinlaniyor','yayinda','gelen_kutusunda','elle_bekliyor','hata','belirsiz','iptal')),
  asama text,
  adim jsonb not null default '{}'::jsonb,
  deneme integer not null default 0,
  sonraki timestamptz,
  kilit text,
  kilit_bitis timestamptz,
  harici_kimlik text,
  baglanti text,
  uyari text,
  hata_kodu text,
  hata text,
  basladi timestamptz,
  bitti timestamptz,
  istatistik jsonb,
  istatistik_zamani timestamptz,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);
create unique index hedefler_paylasim_hesap on hedefler (paylasim_id, hesap_id);
create index hedefler_durum_sonraki on hedefler (durum, sonraki);
create index hedefler_bitti on hedefler (bitti desc);

create table olaylar (
  id bigserial primary key,
  zaman timestamptz not null default now(),
  kim text not null check (kim in ('yonetici','claude','sistem')),
  istemci text,
  tur text not null,
  metin text not null,
  paylasim_id text,
  video_id text,
  hesap_id text
);
create index olaylar_zaman on olaylar (zaman desc);
create index olaylar_paylasim on olaylar (paylasim_id);

create table baglanti_istekleri (
  ozet text primary key,
  platform text not null,
  dogrulayici text not null,
  yonlendirme text not null,
  marka_id text,
  adaylar text,
  bitis timestamptz not null,
  kullanildi timestamptz
);

create table mcp_istemciler (
  id text primary key,
  ad text not null,
  yonlendirmeler text[] not null,
  tur text not null check (tur in ('kayit','belge')),
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now()
);

create table mcp_kodlar (
  ozet text primary key,
  istemci_id text not null,
  istemci_adi text not null,
  yonlendirme text not null,
  meydan_okuma text not null,
  kaynak text not null,
  kapsam text not null,
  bitis timestamptz not null,
  kullanildi timestamptz,
  jeton_id text
);

create table mcp_jetonlar (
  id text primary key,
  tur text not null check (tur in ('oauth','anahtar')),
  istemci_id text not null,
  istemci_adi text not null,
  erisim_ozet text not null,
  erisim_bitis timestamptz,
  onceki_erisim_ozet text,
  onceki_erisim_bitis timestamptz,
  yenileme_ozet text,
  yenileme_bitis timestamptz,
  onceki_yenileme_ozet text,
  yenilendi timestamptz,
  kapsam text not null,
  kaynak text not null,
  olusturuldu timestamptz not null default now(),
  son_kullanim timestamptz,
  iptal timestamptz
);
create unique index mcp_jetonlar_erisim on mcp_jetonlar (erisim_ozet);
create unique index mcp_jetonlar_yenileme on mcp_jetonlar (yenileme_ozet);
create index mcp_jetonlar_onceki on mcp_jetonlar (onceki_yenileme_ozet);
create index mcp_jetonlar_onceki_erisim on mcp_jetonlar (onceki_erisim_ozet);

create table sayaclar (
  anahtar text primary key,
  sayi integer not null,
  bitis timestamptz not null
);
`,
  },
  {
    no: 2,
    ad: "kapak bilgileri",
    sql: `
alter table videolar add column kapak_boyut integer;
alter table videolar add column kareler_boyut integer;
alter table videolar add column kapak_secildi boolean not null default false;
`,
  },
  {
    no: 3,
    ad: "yayın uyarıları",
    sql: `
alter table hedefler add column hata_teknik text;
alter table hedefler add column uyari_goruldu boolean not null default false;
`,
  },
];
