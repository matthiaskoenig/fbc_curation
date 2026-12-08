import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "tests/e2e",
  // A real wasm run of e_coli_core takes a few seconds on a loaded CI machine, and the
  // responsiveness test waits for one to finish.
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  retries: 0,
  reporter: process.env.CI !== undefined ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  // Chromium only. The page's one unusual requirement is instantiating wasm under a strict
  // content security policy, which every current engine treats the same way, and a second
  // browser would double a slow suite for no new answer.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // The built page, not the dev server: the policy, the asset paths and the worker chunk
  // are what a visitor gets, and only a build produces them.
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: process.env.CI === undefined,
    timeout: 180_000,
  },
});
