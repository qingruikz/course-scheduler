import { defineConfig } from "vitest/config";
import { CORE_SCHEMA } from "js-yaml";
import yaml from "@modyfi/vite-plugin-yaml";

export default defineConfig({
  plugins: [yaml({ schema: CORE_SCHEMA })],
  test: {
    include: ["tests/**/*.test.ts"],
    maxWorkers: 2,
    minWorkers: 1,
  },
});
