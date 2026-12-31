import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Kapaklar ve profil resimleri zaten küçük; Vercel'in ücretli resim dönüştürücüsü kullanılmaz.
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores(["app/.well-known/workflow/**", ".next/**", "out/**", "build/**", "next-env.d.ts", ".workflow-data/**"]),
]);
