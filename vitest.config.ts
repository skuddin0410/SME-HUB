import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // components use the automatic JSX runtime, as in Next.js
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      // the real package throws outside a React server bundle; tests run plain Node
      "server-only": fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    setupFiles: ["tests/env-setup.ts"],
    coverage: { provider: "v8", include: ["lib/**"], reporter: ["text-summary"] },
  },
});
