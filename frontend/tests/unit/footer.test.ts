// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import AppFooter from "../../src/components/AppFooter.vue";
import { APP_COMMIT, APP_VERSION, DOI_URL, REPOSITORY_URL } from "../../src/build";

const href = (page: ReturnType<typeof mount>, testid: string) =>
  page.get(`[data-testid="${testid}"]`).attributes("href");

describe("AppFooter", () => {
  it("names who made it", () => {
    expect(mount(AppFooter).text()).toContain("Matthias König");
  });

  it("shows the version the page was built from", () => {
    expect(mount(AppFooter).get('[data-testid="footer-release"]').text()).toBe(APP_VERSION);
  });

  it("links the commit in the short form git prints", () => {
    const page = mount(AppFooter);
    if (APP_COMMIT === "") {
      expect(page.find('[data-testid="footer-commit"]').exists()).toBe(false);
      return;
    }
    expect(page.get('[data-testid="footer-commit"]').text()).toBe(APP_COMMIT.slice(0, 7));
    expect(href(page, "footer-commit")).toContain(APP_COMMIT);
  });

  it("links the repository, the documentation and how to cite", () => {
    const page = mount(AppFooter);
    expect(href(page, "footer-github")).toBe(REPOSITORY_URL);
    expect(href(page, "footer-docs")).toBe("./docs/");
    expect(href(page, "footer-doi")).toBe(DOI_URL);
  });

  it("still says nothing you open here leaves your browser", () => {
    expect(mount(AppFooter).text()).toMatch(/leaves your browser/i);
  });
});
