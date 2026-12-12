// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone fork tooling, run by hand.
// Code Zero branding overlay: swaps the product name in UI copy and carries every translation to
// its new catalog key (GT keys are hashes of the English text). `--undo` restores T3's wording so
// upstream merges stay conflict-free; scripts/code-zero/sync-upstream.sh runs both around a merge.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const ROOT = NodePath.resolve(import.meta.dirname, "../..");
const SOURCE_DIRS = [
  "apps/web/src",
  "apps/desktop/src",
  "packages/client-runtime/src",
  "packages/shared/src",
];
// Every app whose `gt generate` scans one of SOURCE_DIRS.
const CATALOG_APPS = ["apps/web", "apps/desktop", "apps/mobile"];
// Lines naming files, folders, markers or another app's data stay as they are: renaming them would
// orphan what T3 Code or an older build already wrote to disk.
const PROTECTED_LINE = [
  /T3 Code(\.app|\.exe| Helper)/,
  /T3 Code \((Alpha|Dev)\)/,
  /(Written|Added) by T3 Code/,
  /serverInfo/,
  // T3's own phone app and GitHub app keep their store names.
  /T3 Code (for GitHub|app for iPhone|on your phone)|shows the T3 Code app/,
];
// Tests that use the name only as sample input next to other spellings of it.
const SAMPLE_TEXT_FILES = new Set([
  "apps/web/src/components/ChatView.browser.test.tsx",
  "packages/client-runtime/src/authorization/remote.test.ts",
  "packages/shared/src/paletteSearch.test.ts",
  "packages/shared/src/speech.test.ts",
  "packages/shared/src/t3McpToolPresentation.test.ts",
]);

const undo = process.argv.includes("--undo");
const force = process.argv.includes("--force");
// `\s+` also spans JSX text that wraps between the two words.
const sourcePattern = undo ? /\bCode(\s+)Zero\b/g : /\bT3(\s+)Code\b/g;
// Translations also inflect the name: German compounds (T3-Code-App), Swedish genitive (T3 Codes).
const translationPattern = undo ? /\bCode(\s+|-)Zero(?=s?\b)/g : /\bT3(\s+|-)Code(?=s?\b)/g;
const replacement = undo ? "T3$1Code" : "Code$1Zero";
const swapText = (text: string) => text.replace(sourcePattern, replacement);
const swapTranslation = (text: string) => text.replace(translationPattern, replacement);

type Catalogs = Map<string, Record<string, unknown>>;

function run(command: string, args: ReadonlyArray<string>, cwd = ROOT): string {
  return NodeChildProcess.execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 256 * 1024 * 1024,
  });
}

function swapDeep(value: unknown): unknown {
  if (typeof value === "string") return swapText(value);
  if (Array.isArray(value)) return value.map(swapDeep);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, swapDeep(inner)]));
  }
  return value;
}

// Formatting may move a JSX `{" "}` to another line, which splits a message's text differently
// without changing what it says. Comparing this shape pairs such messages up anyway.
function shape(value: unknown): unknown {
  if (typeof value === "string") return value.replace(/\s+/g, " ");
  if (!Array.isArray(value)) {
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]));
  }
  const merged: unknown[] = [];
  for (const item of value.map(shape)) {
    const last = merged.at(-1);
    if (typeof item === "string" && typeof last === "string") {
      merged[merged.length - 1] = `${last}${item}`.replace(/\s+/g, " ");
    } else {
      merged.push(item);
    }
  }
  return merged;
}

function catalogDir(app: string) {
  return NodePath.join(ROOT, app, "src/i18n/translations");
}

function readCatalogs(app: string): Catalogs {
  const catalogs: Catalogs = new Map();
  for (const file of NodeFS.readdirSync(catalogDir(app))) {
    if (!file.endsWith(".json")) continue;
    const text = NodeFS.readFileSync(NodePath.join(catalogDir(app), file), "utf8");
    catalogs.set(file.slice(0, -".json".length), JSON.parse(text));
  }
  return catalogs;
}

// gt writes each entry from a top-level line (`  "key": value`); later lines until the next one
// continue its value.
function readEntries(text: string): Map<string, string> {
  const entries = new Map<string, string>();
  let key: string | undefined;
  let value: string[] = [];
  const flush = () => {
    if (key !== undefined) entries.set(key, value.join("\n").replace(/,$/, ""));
  };
  for (const line of text.split("\n")) {
    const start = /^ {2}"([^"]+)": (.*)$/.exec(line);
    if (start) {
      flush();
      key = start[1];
      value = [start[2] ?? ""];
    } else if (key !== undefined && line !== "}" && line !== "") {
      value.push(line);
    }
  }
  flush();
  return entries;
}

function readCatalogTexts(app: string) {
  const texts = new Map<string, Map<string, string>>();
  for (const locale of readCatalogs(app).keys()) {
    const path = NodePath.join(catalogDir(app), `${locale}.json`);
    texts.set(locale, readEntries(NodeFS.readFileSync(path, "utf8")));
  }
  return texts;
}

function isProtected(content: string, start: number, end: number) {
  const lineStart = content.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = content.indexOf("\n", end);
  const line = content.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
  return PROTECTED_LINE.some((protectedLine) => protectedLine.test(line));
}

function rewriteSources() {
  const files = run("git", ["ls-files", "-z", "--", ...SOURCE_DIRS])
    .split("\0")
    .filter((file) => /\.tsx?$/.test(file) && !SAMPLE_TEXT_FILES.has(file));
  let replaced = 0;
  const changedFiles: string[] = [];
  for (const file of files) {
    const path = NodePath.join(ROOT, file);
    const content = NodeFS.readFileSync(path, "utf8");
    let fileReplaced = 0;
    const next = content.replace(sourcePattern, (match, space: string, offset: number) => {
      if (isProtected(content, offset, offset + match.length)) return match;
      fileReplaced++;
      return replacement.replace("$1", space);
    });
    if (fileReplaced === 0) continue;
    NodeFS.writeFileSync(path, next);
    replaced += fileReplaced;
    changedFiles.push(path);
  }
  return { replaced, changedFiles };
}

function carryTranslations(
  app: string,
  before: Catalogs,
  beforeText: ReadonlyMap<string, ReadonlyMap<string, string>>,
) {
  const after = readCatalogs(app);
  const englishBefore = before.get("en") ?? {};
  const englishAfter = after.get("en") ?? {};
  // Only keys gt dropped can have been renamed. Texts that differ only by context share their
  // English, so they pair up in catalog order.
  const droppedKeys = new Map<string, string[]>();
  for (const [key, english] of Object.entries(englishBefore)) {
    if (key in englishAfter) continue;
    const text = JSON.stringify(shape(swapDeep(english)));
    droppedKeys.set(text, [...(droppedKeys.get(text) ?? []), key]);
  }
  const renamed = new Map<string, string>();
  const unmatched: string[] = [];
  for (const [key, english] of Object.entries(englishAfter)) {
    if (key in englishBefore) continue;
    const oldKey = droppedKeys.get(JSON.stringify(shape(english)))?.shift();
    if (oldKey === undefined) {
      unmatched.push(JSON.stringify(english));
      continue;
    }
    renamed.set(oldKey, key);
  }
  // Entries are edited as text so untouched ones keep gt's layout, and each renamed key keeps its
  // old slot (gt appends new keys elsewhere). Together `--undo` restores the catalogs exactly.
  const written: string[] = [];
  for (const locale of after.keys()) {
    const path = NodePath.join(catalogDir(app), `${locale}.json`);
    const generated = readEntries(NodeFS.readFileSync(path, "utf8"));
    const previous = beforeText.get(locale) ?? new Map<string, string>();
    // gt re-lays out every entry when it rewrites a file, so reuse the previous text. Translators
    // sometimes name the app where English does not, so translations are swapped throughout.
    for (const key of generated.keys()) {
      const old = previous.get(key);
      if (old !== undefined) generated.set(key, locale === "en" ? old : swapTranslation(old));
    }
    for (const [oldKey, key] of renamed) {
      const old = previous.get(oldKey);
      if (old === undefined) continue;
      if (locale !== "en") {
        generated.set(key, swapTranslation(old));
        continue;
      }
      // English must mirror the source; keep gt's text where formatting re-split the message.
      const swapped = swapText(old);
      if (JSON.stringify(JSON.parse(swapped)) === JSON.stringify(englishAfter[key])) {
        generated.set(key, swapped);
      }
    }
    const ordered = new Map<string, string>();
    for (const oldKey of previous.keys()) {
      const key = renamed.get(oldKey) ?? oldKey;
      const value = generated.get(key);
      if (value !== undefined) ordered.set(key, value);
    }
    for (const [key, value] of generated) if (!ordered.has(key)) ordered.set(key, value);
    const body = [...ordered].map(([key, value]) => `  ${JSON.stringify(key)}: ${value}`);
    NodeFS.writeFileSync(path, `{\n${body.join(",\n")}\n}\n`);
    written.push(path);
  }
  return { carried: renamed.size, unmatched, written };
}

if (!force && run("git", ["status", "--porcelain", "--", ...SOURCE_DIRS]).trim() !== "") {
  console.error(
    "Abbruch: In den Quellordnern gibt es ungespeicherte Änderungen. Erst committen (oder --force).",
  );
  process.exit(1);
}

console.log(undo ? "Code Zero -> T3 Code (Rückbau vor dem Merge)" : "T3 Code -> Code Zero");
const before = new Map(CATALOG_APPS.map((app) => [app, readCatalogs(app)]));
const beforeText = new Map(CATALOG_APPS.map((app) => [app, readCatalogTexts(app)]));
const { replaced, changedFiles } = rewriteSources();
console.log(`Quelltext: ${replaced} Stellen in ${changedFiles.length} Dateien ersetzt.`);
// The names differ in length, so lines may wrap differently. Format before gt reads the source:
// the commit hook would format it later anyway, and the catalog keys must match that result.
if (changedFiles.length > 0) run("pnpm", ["exec", "vp", "fmt", ...changedFiles]);

const catalogFiles: string[] = [];
for (const app of CATALOG_APPS) {
  run("pnpm", ["run", "--silent", "i18n:generate"], NodePath.join(ROOT, app));
  const { carried, unmatched, written } = carryTranslations(
    app,
    before.get(app) ?? new Map(),
    beforeText.get(app) ?? new Map(),
  );
  catalogFiles.push(...written);
  console.log(`${app}: ${carried} Übersetzungen auf neue Schlüssel übertragen.`);
  for (const english of unmatched) console.warn(`  ohne alte Übersetzung: ${english}`);
}
run("pnpm", ["exec", "vp", "fmt", ...catalogFiles]);

const leftover = undo ? /\bCode\s+Zero\b/ : /\bT3\s+Code\b/;
for (const app of CATALOG_APPS) {
  const english = readCatalogs(app).get("en") ?? {};
  const remaining = Object.values(english).filter((value) =>
    leftover.test(JSON.stringify(value)),
  ).length;
  if (remaining > 0) {
    console.log(`${app}: ${remaining} Texte behalten den alten Namen (geschützt oder außerhalb).`);
  }
}
