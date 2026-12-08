import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

// `node` is the default because most of the suite is plain modules and the engine tests
// instantiate a real WebAssembly module. A component test opts into a DOM with
// `// @vitest-environment jsdom` at the top of its own file.
export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
