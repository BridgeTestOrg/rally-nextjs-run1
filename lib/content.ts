import rally from "@/content/rally.json";

/**
 * Every user-facing string on the Rally page, typed from the JSON file.
 *
 * Safe to import from both server and client modules: no `server-only`, no
 * Node APIs. Client components should still prefer receiving the strings they
 * need as props so the whole file is not shipped to the browser.
 */
export const content = rally;

export type Content = typeof rally;

const PLACEHOLDER = /\{([^{}]+)\}/g;

/**
 * Replace each `{name}` in `template` with `String(values[name])`.
 * Placeholders without a matching own key are left exactly as written.
 */
export function fill(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(PLACEHOLDER, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name)
      ? String(values[name])
      : match,
  );
}
