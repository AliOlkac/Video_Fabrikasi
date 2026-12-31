import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";

/**
 * Next.js'i ayağa kaldırmadan panelin dış kapılarını (MCP, OAuth, .well-known)
 * gerçek HTTP üzerinden sunar; gerçek MCP istemcisi buna bağlanır.
 */
type Kapi = (istek: Request) => Response | Promise<Response>;
type Kapilar = Partial<Record<"GET" | "POST" | "DELETE" | "OPTIONS", Kapi>>;

export type PanelSunucusu = { kok: string; gunluk: { yontem: string; yol: string; durum: number }[]; durdur: () => Promise<void> };

export async function panelSunucusu(yollar: Record<string, Kapilar>): Promise<PanelSunucusu> {
  const gunluk: PanelSunucusu["gunluk"] = [];
  const sunucu: Server = createServer(async (req, res) => {
    const u = new URL(req.url!, `http://${req.headers.host}`);
    const es = Object.keys(yollar)
      .sort((a, b) => b.length - a.length)
      .find((y) => u.pathname === y || u.pathname.startsWith(`${y}/`));
    const isle = es ? yollar[es]![req.method as keyof Kapilar] : undefined;
    if (!isle) {
      gunluk.push({ yontem: req.method!, yol: u.pathname, durum: 404 });
      res.writeHead(404).end();
      return;
    }
    const parcalar: Buffer[] = [];
    for await (const p of req) parcalar.push(p as Buffer);
    const kes = new AbortController();
    res.on("close", () => !res.writableEnded && kes.abort());
    const y = await isle(
      new Request(u, {
        method: req.method,
        headers: Object.entries(req.headers).map(([a, d]) => [a, String(d)] as [string, string]),
        signal: kes.signal,
        ...(parcalar.length ? { body: Buffer.concat(parcalar) } : {}),
      }),
    );
    gunluk.push({ yontem: req.method!, yol: u.pathname, durum: y.status });
    res.writeHead(y.status, Object.fromEntries(y.headers));
    if (y.body) Readable.fromWeb(y.body as ReadableStream).pipe(res);
    else res.end();
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  return {
    kok: `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}`,
    gunluk,
    durdur: async () => {
      sunucu.closeAllConnections();
      await new Promise((r) => sunucu.close(r));
    },
  };
}
