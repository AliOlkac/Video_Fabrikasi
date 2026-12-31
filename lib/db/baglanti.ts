import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import { AcikHata } from "../hata";
import { veritabaniAdresi } from "../ortam";
import { GOCLER } from "./gocler";
import * as sema from "./sema";

export type Veritabani = NodePgDatabase<typeof sema>;
export type Islem = Parameters<Parameters<Veritabani["transaction"]>[0]>[0];

export class VeritabaniYok extends AcikHata {
  constructor() {
    super("Veritabanı henüz bağlı değil.");
    this.name = "VeritabaniYok";
  }
}

type Ortak = { havuz: Pool; db: Veritabani; hazirlik: Promise<void> | null; adres: string };

// Geliştirme sırasında kod yenilendikçe yeni bağlantı havuzu açılmasın.
const saklanan = globalThis as unknown as { __videoFabrikasiDb?: Ortak };

function ortak(): Ortak {
  const adres = veritabaniAdresi();
  if (!adres) throw new VeritabaniYok();
  if (!saklanan.__videoFabrikasiDb || saklanan.__videoFabrikasiDb.adres !== adres) {
    const havuz = new Pool({
      connectionString: adres,
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
      application_name: "video-fabrikasi",
    });
    // Boştaki bağlantı koparsa (veritabanı uykuya geçince olur) süreç çökmesin.
    havuz.on("error", (hata) => console.warn("Boştaki veritabanı bağlantısı kapandı:", hata.message));
    attachDatabasePool(havuz);
    saklanan.__videoFabrikasiDb = { havuz, db: drizzle(havuz, { schema: sema }), hazirlik: null, adres };
  }
  return saklanan.__videoFabrikasiDb;
}

/** Veritabanına tek giriş kapısı. Tablolar eksikse önce onları kurar. */
export async function veritabani(): Promise<Veritabani> {
  const o = ortak();
  o.hazirlik ??= gocleriUygula(o.havuz).catch((hata) => {
    o.hazirlik = null; // Bir sonraki istek yeniden denesin.
    throw hata;
  });
  await o.hazirlik;
  return o.db;
}

export async function gocleriUygula(havuz: Pool): Promise<void> {
  const son = GOCLER.at(-1)?.no ?? 0;
  const varMi = await havuz.query<{ var: boolean }>("select to_regclass('public.gocler') is not null as var");
  if (varMi.rows[0]?.var) {
    const { rows } = await havuz.query<{ no: number | null }>("select max(no) as no from gocler");
    if ((rows[0]?.no ?? 0) >= son) return;
  }

  const istemci: PoolClient = await havuz.connect();
  try {
    await istemci.query("begin");
    // Aynı anda açılan iki sunucu tabloları birlikte kurmaya kalkmasın.
    await istemci.query("select pg_advisory_xact_lock(724613001)");
    await istemci.query("create table if not exists gocler (no integer primary key, ad text not null, uygulandi timestamptz not null default now())");
    const { rows } = await istemci.query<{ no: number }>("select no from gocler");
    const uygulanan = new Set(rows.map((r) => r.no));
    for (const goc of GOCLER) {
      if (uygulanan.has(goc.no)) continue;
      await istemci.query(goc.sql);
      await istemci.query("insert into gocler (no, ad) values ($1, $2)", [goc.no, goc.ad]);
    }
    await istemci.query("commit");
  } catch (hata) {
    await istemci.query("rollback").catch(() => {});
    throw hata;
  } finally {
    istemci.release();
  }
}

export { sema };
