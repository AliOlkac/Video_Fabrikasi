"use client";

/** Sayfa düzeni de açılamazsa görünür; panelin stil dosyası yüklenmediği için biçimi kendi içindedir. */
export default function BuyukHata({ error, retry }: { error: unknown; retry: () => void }) {
  const kod = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <html lang="tr">
      <head>
        <title>Panel açılamadı</title>
        <style>{`
          :root { color-scheme: light dark; }
          body { margin: 0; min-height: 100dvh; display: grid; place-content: center; padding: 24px; box-sizing: border-box; background: #eff1f3; color: #14171d; font: 17px/1.5 system-ui, sans-serif; }
          main { max-width: 560px; }
          h1 { margin: 0; font-size: 29px; line-height: 1.15; }
          p { margin: 12px 0 0; }
          button { margin-top: 24px; min-height: 48px; padding: 0 20px; border: 0; border-radius: 12px; background: #14171d; color: #fff; font: 700 17px system-ui, sans-serif; cursor: pointer; }
          small { display: block; margin-top: 24px; font-size: 15px; }
          @media (prefers-color-scheme: dark) { body { background: #0f1216; color: #f1f3f5; } button { background: #f1f3f5; color: #14171d; } }
        `}</style>
      </head>
      <body>
        <main role="alert">
          <h1>Panel açılamadı</h1>
          <p>Videoların ve planlı yayınların yerinde duruyor. Çoğu zaman bir kez daha denemek yeter.</p>
          <button type="button" onClick={() => retry()}>
            Yeniden dene
          </button>
          {kod && <small>Sürerse Vercel kayıtlarında şu kodu ara: {kod}</small>}
        </main>
      </body>
    </html>
  );
}
