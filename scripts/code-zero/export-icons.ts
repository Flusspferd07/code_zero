// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone fork tooling, run by hand.
// Renders Code Zero's app and web icons from assets/code-zero/*.svg (T3 uses Icon Composer on
// macOS, which Kali does not have). Run after changing an SVG: node scripts/code-zero/export-icons.ts
// scripts/lib/brand-assets.ts points the desktop and web builds at these files.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import sharp from "sharp";

import { encodePngIco, WINDOWS_ICON_SIZES } from "../lib/icon-export.ts";

const ROOT = NodePath.resolve(import.meta.dirname, "../..");
const ASSETS = NodePath.join(ROOT, "assets/code-zero");
// Production builds use the dark tile; development builds the light one, so they are told apart.
const VARIANTS = { prod: "icon.svg", dev: "icon-light.svg" } as const;
// The classic macOS safe area: an 824px body inset 100px on a 1024px canvas.
const MAC_BODY = 824;

async function exportVariant(variant: keyof typeof VARIANTS) {
  const svg = NodeFS.readFileSync(NodePath.join(ASSETS, VARIANTS[variant]));
  const master = await sharp(svg).resize(1024, 1024).png().toBuffer();
  const png = (size: number) => sharp(master).resize(size, size).png().toBuffer();
  const dir = NodePath.join(ASSETS, variant);
  NodeFS.mkdirSync(dir, { recursive: true });
  const write = (name: string, contents: Buffer) => {
    NodeFS.writeFileSync(NodePath.join(dir, name), contents);
    console.log(`  ${NodePath.relative(ROOT, NodePath.join(dir, name))}`);
  };
  const ico = async () =>
    encodePngIco(
      await Promise.all(
        WINDOWS_ICON_SIZES.map(async (size) => ({ size, contents: await png(size) })),
      ),
    );

  write("universal-1024.png", master);
  const inset = (1024 - MAC_BODY) / 2;
  write(
    "macos-1024.png",
    await sharp(await png(MAC_BODY))
      .extend({ top: inset, bottom: inset, left: inset, right: inset, background: "#0000" })
      .png()
      .toBuffer(),
  );
  write("windows.ico", await ico());
  write("web-favicon.ico", await ico());
  write("web-favicon-16x16.png", await png(16));
  write("web-favicon-32x32.png", await png(32));
  write("web-apple-touch-180.png", await png(180));
  write("web-icon-192x192.png", await png(192));
  write("web-icon-512x512.png", await png(512));
}

for (const variant of Object.keys(VARIANTS) as Array<keyof typeof VARIANTS>) {
  console.log(`${variant}:`);
  await exportVariant(variant);
}

// The web dev server serves apps/web/public directly; builds swap in the production set.
const publicDir = NodePath.join(ROOT, "apps/web/public");
const publicCopies = {
  "favicon.ico": "web-favicon.ico",
  "favicon-16x16.png": "web-favicon-16x16.png",
  "favicon-32x32.png": "web-favicon-32x32.png",
  "apple-touch-icon.png": "web-apple-touch-180.png",
  "icon-192x192.png": "web-icon-192x192.png",
  "icon-512x512.png": "web-icon-512x512.png",
};
for (const [target, source] of Object.entries(publicCopies)) {
  NodeFS.copyFileSync(NodePath.join(ASSETS, "dev", source), NodePath.join(publicDir, target));
}
console.log("apps/web/public: Dev-Icons kopiert.");
