"use server";

import { sql } from "drizzle-orm";
import { veritabani } from "@/lib/db/baglanti";
import { eylem } from "@/lib/eylem";

/** Sayfa açılmadığında nedenini sorar: veritabanına ulaşılamıyorsa ne yapılacağı yazılır. */
export async function arizaNedeni() {
  return eylem(
    async () => {
      const db = await veritabani();
      await db.execute(sql`select 1`);
    },
    { tazele: false },
  );
}
