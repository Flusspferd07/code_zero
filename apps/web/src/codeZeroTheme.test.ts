import { describe, expect, it } from "vite-plus/test";

import indexHtml from "../index.html?raw";
import {
  getThemeColorsForMode,
  getThemeDefinition,
  themeColorToHex,
  ZERO_THEME,
  type ThemeColorRole,
  type ThemeColors,
} from "./themePalette";

function luminance(value: string): number {
  const hex = themeColorToHex(value);
  if (!hex) throw new Error(`Expected a theme color, received ${value}`);
  return [1, 3, 5]
    .map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
}

function contrast(colors: ThemeColors, foreground: ThemeColorRole, background: ThemeColorRole) {
  const first = luminance(colors[foreground]);
  const second = luminance(colors[background]);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

// Readable pairs, as the app's own generated palettes are held to.
const READABLE_PAIRS: ReadonlyArray<[ThemeColorRole, ThemeColorRole, number]> = [
  ["text", "canvas", 7],
  ["textMuted", "canvas", 4.5],
  ["mutedForeground", "muted", 4.5],
  ["placeholder", "surfaceRaised", 4.5],
  ["accentForeground", "accent", 4.5],
  ["messageActionForeground", "messageAction", 4.5],
  ["messageForeground", "messageSurface", 4.5],
  ["secondaryForeground", "secondary", 4.5],
  ["sidebarForeground", "sidebar", 4.5],
  ["sidebarMutedForeground", "sidebar", 4.5],
  ["errorForeground", "errorSurface", 4.5],
  ["searchMatchForeground", "searchMatchBackground", 4.5],
  ["searchMatchActiveForeground", "searchMatchActiveBackground", 4.5],
  ["terminalForeground", "terminalBackground", 7],
];

describe("Zero theme", () => {
  it("resolves as a built-in theme", () => {
    expect(getThemeDefinition("zero")).toBe(ZERO_THEME);
  });

  it.each(["light", "dark"] as const)("keeps %s text readable", (mode) => {
    const colors = getThemeColorsForMode(ZERO_THEME, mode);
    expect(colors).not.toBeNull();
    for (const [foreground, background, minimum] of READABLE_PAIRS) {
      expect(
        contrast(colors!, foreground, background),
        `${mode} ${foreground} on ${background}`,
      ).toBeGreaterThanOrEqual(minimum);
    }
  });

  it("keeps the boot splash in sync with the palette", () => {
    const source = indexHtml.match(/const BUILT_IN_THEME_PALETTES = (\{[\s\S]*?\n {8}\});/)?.[1];
    expect(source).toBeDefined();
    const palettes = new Function(`return ${source}`)() as Record<
      string,
      Record<string, Record<string, string>>
    >;
    for (const mode of ["light", "dark"] as const) {
      const colors = getThemeColorsForMode(ZERO_THEME, mode)!;
      expect(palettes.zero?.[mode]).toEqual({
        background: colors.canvas,
        foreground: colors.text,
        accent: colors.accent,
        chrome: colors.chrome,
      });
    }
  });

  it.each([
    { prefersDark: true, mode: "dark" as const },
    { prefersDark: false, mode: "light" as const },
  ])("is the default for a fresh profile ($mode OS)", ({ prefersDark, mode }) => {
    const boot = runBootScript({}, prefersDark);
    expect(boot.storage).toMatchObject({
      "t3code:theme": "zero",
      "t3code:theme-appearance-mode": "system",
    });
    expect(boot.themeId).toBe("zero");
    expect(boot.isDark).toBe(prefersDark);
    expect(boot.backgroundColor).toBe(getThemeColorsForMode(ZERO_THEME, mode)!.chrome);
  });

  it("leaves a theme the user picked alone", () => {
    const boot = runBootScript(
      { "t3code:theme": "system", "t3code:theme-appearance-mode": "dark" },
      false,
    );
    expect(boot.storage["t3code:theme"]).toBe("system");
    expect(boot.themeId).toBeUndefined();
    expect(boot.isDark).toBe(true);
  });
});

// A trimmed copy of themeBoot.test.ts's harness, with a writable storage.
function runBootScript(initial: Record<string, string>, prefersDark: boolean) {
  const script = indexHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Could not find the inline boot script in index.html");
  const storage: Record<string, string> = { ...initial };
  const classes = new Set<string>();
  const documentElement = {
    dataset: {} as Record<string, string | undefined>,
    classList: {
      add: (name: string) => void classes.add(name),
      remove: (name: string) => void classes.delete(name),
      toggle: (name: string, force?: boolean) => {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    style: { backgroundColor: "", setProperty: () => {} },
  };
  const fakeWindow = {
    localStorage: {
      getItem: (key: string): string | null => storage[key] ?? null,
      setItem: (key: string, value: string) => {
        storage[key] = value;
      },
    },
    matchMedia: () => ({ matches: prefersDark }),
  };
  const fakeDocument = { documentElement, querySelectorAll: () => [] };
  const fakeCss = {
    supports: (property: string, value: string) =>
      property === "color" && themeColorToHex(value) !== null,
  };
  new Function("window", "document", "CSS", script)(fakeWindow, fakeDocument, fakeCss);
  return {
    storage,
    themeId: documentElement.dataset.themeId,
    isDark: classes.has("dark"),
    backgroundColor: documentElement.style.backgroundColor,
  };
}
