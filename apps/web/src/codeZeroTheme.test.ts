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
});
