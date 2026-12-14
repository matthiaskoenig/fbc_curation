// @vitest-environment jsdom
// createWebHashHistory reads window.location when it is constructed, so importing the
// router at all needs a DOM.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { router } from "../../src/router";

const DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

describe("the policy", () => {
  // Resolved from the project root rather than from import.meta.url: under jsdom a module
  // is served over http, so its own url is not a file url.
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

  it.each(DIRECTIVES)("states %s", (directive) => expect(html).toContain(directive));

  it("states it in a meta element", () =>
    expect(html).toMatch(/<meta\s+http-equiv="Content-Security-Policy"/));
});

describe("the router", () => {
  // vue-router's hash history carries "/#" as its base, where web history would carry "/".
  it("uses hash history", () => expect(router.options.history.base).toBe("/#"));

  it.each([
    ["home", "#/"],
    ["run", "#/run"],
  ])("resolves %s", (name, href) => expect(router.resolve({ name }).href).toBe(href));

  // `resolve` does not follow a redirect, so this asserts on where a navigation lands,
  // which is what a visitor following a stale link actually gets.
  it("sends an unknown path home", async () => {
    await router.push("/nothing/here");
    expect(router.currentRoute.value.name).toBe("home");
  });
});
