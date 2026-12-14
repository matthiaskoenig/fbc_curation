import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

import viteConfig from "./vite.config.ts";

// `node` is the default because most of the suite is plain modules and the engine tests
// instantiate a real WebAssembly module. A component test opts into a DOM with
// `// @vitest-environment jsdom` at the top of its own file.
export default defineConfig({
  plugins: [vue()],
  // the same build information the application is given, so a test can check it
  define: viteConfig.define,
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
