import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": new URL("./", import.meta.url).pathname,
      // Outside React Server Components `server-only` throws on import; tests load its empty variant (step 40).
      "server-only": new URL("./node_modules/server-only/empty.js", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    env: {
      TZ: "UTC",
    },
    coverage: {
      include: ["lib/domain/**/*.ts"],
      // Fixtures and helpers of the tests are not domain code (step 57).
      exclude: ["lib/domain/__tests__/**"],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
    },
  },
});
