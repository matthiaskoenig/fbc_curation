import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// `base` is relative so the build does not depend on the prefix it is served under:
// GitHub Pages serves this at a custom domain's root and at /fbc_curation/ alike.
export default defineConfig({
  base: "./",
  plugins: [vue(), tailwindcss()],
});
