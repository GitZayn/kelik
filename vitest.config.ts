import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // CI runners are slower and heavily parallel: server/site
    // creation tests (scrypt setup, site create, publish) can
    // pass locally in ~1s yet exceed Vitest's 5s default under
    // CI load, failing as a timeout rather than a real defect.
    // 30s keeps genuine hangs failing while removing that flake.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
