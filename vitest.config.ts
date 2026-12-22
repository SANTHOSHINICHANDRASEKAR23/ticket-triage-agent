
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const rootDirectory = fileURLToPath(
  new URL(".", import.meta.url)
);

export default defineConfig({
  resolve: {
    alias: {
      "@": rootDirectory,
    },
  },

  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],

    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["lib/**/*.ts", "app/api/**/*.ts"],
      exclude: [
        "**/*.d.ts",
        "**/generated/**",
        "**/node_modules/**",
      ],
    },
  },
});
