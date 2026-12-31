import { vi } from "vitest";

/** Next.js'in istek ortamı: çerezler, başlıklar, yönlendirme. Sunucu işlemleri testte bunlarla çalışır. */

export class Yonlendi extends Error {
  constructor(readonly adres: string) {
    super(`yönlendi: ${adres}`);
  }
}

export const istek = {
  cerezler: new Map<string, { deger: string; secenekler?: Record<string, unknown> }>(),
  basliklar: {} as Record<string, string>,
};

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, io: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (adres: string) => {
    throw new Yonlendi(adres);
  },
  unstable_rethrow: (hata: unknown) => {
    if (hata instanceof Yonlendi) throw hata;
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(istek.basliklar),
  cookies: async () => ({
    get: (ad: string) => {
      const c = istek.cerezler.get(ad);
      return c && { name: ad, value: c.deger };
    },
    set: (ad: string, deger: string, secenekler?: Record<string, unknown>) => void istek.cerezler.set(ad, { deger, secenekler }),
    delete: (ad: string) => void istek.cerezler.delete(ad),
  }),
}));

export function form(alanlar: Record<string, string | File | (string | File)[]>): FormData {
  const f = new FormData();
  for (const [ad, deger] of Object.entries(alanlar)) for (const d of Array.isArray(deger) ? deger : [deger]) f.append(ad, d);
  return f;
}
