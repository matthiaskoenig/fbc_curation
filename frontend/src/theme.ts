/** The three choices a visitor has. `system` follows the operating system. */
export type Theme = "light" | "dark" | "system";

/**
 * Puts the chosen theme on the document element.
 *
 * Tailwind's dark variant is wired to a `dark` class rather than to the media query, so that
 * `system` can resolve to either and an explicit choice can override the operating system.
 */
export function applyTheme(theme: Theme): void {
  const dark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches === true);

  document.documentElement.classList.toggle("dark", dark);
}
