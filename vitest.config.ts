import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.ts"], globals: true },
  resolve: {
    alias: {
      "@": path("./src"),
      // The real package throws when imported outside Next.js.
      "server-only": path("./tests/stubs/server-only.ts"),
    },
  },
});
