import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as sema from "@/lib/db/sema";
import { veritabani } from "@/lib/db/baglanti";
import { GOCLER } from "@/lib/db/gocler";
import { yeniVeritabani } from "./sahte/kurulum";

let kapat: () => Promise<void>;
beforeAll(async () => {
  kapat = await yeniVeritabani();
});
afterAll(() => kapat());

const tablolar = (Object.values(sema) as unknown[]).filter((x): x is PgTable => typeof x === "object" && x !== null && Symbol.for("drizzle:IsDrizzleTable") in x);

describe("veritabanı şeması", () => {
  it("kodla kurulum SQL'i aynı sütunları tanımlar", async () => {
    const db = await veritabani();
    const { rows } = await db.execute<{ table_name: string; column_name: string; is_nullable: string; column_default: string | null }>(
      sql`select table_name, column_name, is_nullable, column_default from information_schema.columns where table_schema = 'public'`,
    );
    const gercek = (tablo: string) =>
      Object.fromEntries(rows.filter((r) => r.table_name === tablo).map((r) => [r.column_name, { bosOlabilir: r.is_nullable === "YES", varsayilan: r.column_default !== null }]));
    expect(tablolar.length).toBeGreaterThan(10);
    for (const t of tablolar) {
      const c = getTableConfig(t);
      const beklenen = Object.fromEntries(c.columns.map((s) => [s.name, { bosOlabilir: !s.notNull && !s.primary, varsayilan: s.hasDefault || s.columnType === "PgBigSerial53" }]));
      expect(gercek(c.name), c.name).toEqual(beklenen);
    }
    const bilinen = new Set([...tablolar.map((t) => getTableConfig(t).name), "gocler"]);
    expect([...new Set(rows.map((r) => r.table_name))].filter((t) => !bilinen.has(t))).toEqual([]);
  });

  it("dizinler de aynıdır", async () => {
    const db = await veritabani();
    const { rows } = await db.execute<{ indexname: string; tablename: string }>(sql`select indexname, tablename from pg_indexes where schemaname = 'public' and indexname not like '%_pkey'`);
    const beklenen = tablolar.flatMap((t) => getTableConfig(t).indexes.map((i) => i.config.name)).sort();
    expect(rows.map((r) => r.indexname).sort()).toEqual(beklenen);
  });

  it("aynı anda açılan iki sunucu kurulumu bozmaz", async () => {
    const { Pool } = await import("pg");
    const { gocleriUygula } = await import("@/lib/db/baglanti");
    const baska = await yeniVeritabani();
    const havuzlar = Array.from({ length: 6 }, () => new Pool({ connectionString: process.env.DATABASE_URL, max: 1 }).on("error", () => {}));
    await Promise.all(havuzlar.map((h) => gocleriUygula(h)));
    const { rows } = await havuzlar[0]!.query("select count(*)::int as n from gocler");
    expect(rows[0].n).toBe(GOCLER.length);
    await Promise.all(havuzlar.map((h) => h.end()));
    await baska();
  });
});
