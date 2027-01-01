/**
 * Vercel panosundaki sayfalara doğrudan bağlantılar. "[team]" ve "[project]" bilerek böyle:
 * Vercel bunları açılışta seçtirir, panel sahibinin takım adını bilmek gerekmez.
 */
const sayfa = (yol: string, baslik: string) => `https://vercel.com/d?to=${encodeURIComponent(`/[team]/[project]/${yol}`)}&title=${encodeURIComponent(baslik)}`;

export const VERCEL = {
  depo: sayfa("stores", "Storage"),
  degiskenler: sayfa("settings/environment-variables", "Environment Variables"),
  kurulumlar: sayfa("deployments", "Deployments"),
} as const;
