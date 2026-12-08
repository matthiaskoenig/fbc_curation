import js from "@eslint/js";
import globals from "globals";
import prettier from "eslint-config-prettier";
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";

// The page is a thin layer over the WebAssembly module, and the one file allowed to call it
// is src/engine/engine.ts. Everything else reaching fbc-core directly would put format
// knowledge, or a second module instance, somewhere the design forbids. The rule is here
// before there is anything to restrict so that it cannot be added as an afterthought.
const ENGINE_ONLY = {
  files: ["src/**/*.{ts,vue}"],
  ignores: ["src/engine/engine.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          {
            name: "fbc-core",
            message:
              "Only src/engine/engine.ts may call the wasm module. Use the engine facade instead.",
          },
        ],
        patterns: [
          {
            group: ["fbc-core/*", "pymetadata-core", "pymetadata-core/*"],
            message:
              "Archives and the FROG format belong in the module, not in the page. See the design's approach B.",
          },
        ],
      },
    ],
  },
};

export default tseslint.config(
  { ignores: ["dist/", "dist-e2e/", "public/examples/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  // The build scripts run under bare node in CI, so they get node's globals rather than a
  // browser's. Nothing in src/ does: a page that reaches for `process` is a bug.
  {
    files: ["scripts/**/*.mjs", "*.config.{ts,js}"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  // The page runs in a browser: it gets File, Blob, DragEvent and window, and deliberately
  // not node's globals, so a page reaching for `process` stays an error.
  {
    files: ["src/**/*.{ts,vue}"],
    languageOptions: { globals: globals.browser },
  },
  // The unit tests run under node too, and read fixtures from disk.
  {
    files: ["tests/unit/**/*.ts"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  tseslint.configs.recommended,
  pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  ENGINE_ONLY,
  prettier,
);
