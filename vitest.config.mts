import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["testler/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      TZ: "UTC",
      PANEL_SIFRESI: "deneme-sifresi-1",
      GIZLI_ANAHTAR: "test-anahtari-test-anahtari-test-anahtari",
      BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_testdepo_sir",
    },
  },
});
