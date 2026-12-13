// Usage: node scripts/import-obz.mjs <set-key> <extracted-obz-dir> [display name]
// Turns an Open Board Format set (unzip the .obz first, or use
// fetch-coughdrop.mjs) into shared/data/sets/<set-key>.ts, then regenerates
// shared/data/index.ts, native/symbols.ts and assets/symbols/CREDITS.md from
// every set. Symbols are shared, hash-named PNGs in assets/symbols.
// Needs rsvg-convert (SVG and oversized/JPEG symbols) and curl (URL-only
// images). Re-run with the same key to replace that set.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";

const [key, dir, displayName] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/.test(key ?? "") || !dir)
  throw new Error(
    "Usage: node scripts/import-obz.mjs <set-key [a-z0-9-]> <extracted-obz-dir> [name]",
  );
const src = resolve(dir);
const out = "assets/symbols";
const setsDir = "shared/data/sets";
const defaultSet = "communikate20";
// The set is untrusted input: never follow a path outside its directory.
const inside = (path) => {
  const full = resolve(src, path);
  if (!full.startsWith(src + sep)) throw new Error(`Unsafe path: ${path}`);
  return full;
};
const read = (path) => JSON.parse(readFileSync(inside(path), "utf8"));
const spokenFixes = { "execuse me": "excuse me" };
const actions = { ":clear": "clear", ":backspace": "backspace", ":space": "space", ":shift": "shift" };
const wordActions = new Set([":suggestion"]); // CoughDrop: tile keeps its default word
const work = join(src, ".import");
mkdirSync(work, { recursive: true });
mkdirSync(out, { recursive: true });
mkdirSync(setsDir, { recursive: true });

// Raw bytes of an OBF image: a file in the set, an inline data URI, or an
// HTTPS URL downloaded into the (untrusted) set directory.
function imageBytes(image) {
  if (image.path) return readFileSync(inside(image.path));
  const data = String(image.data ?? "").match(/^data:[^,]*;base64,(.*)$/s);
  if (data) return Buffer.from(data[1], "base64");
  if (!String(image.url ?? "").startsWith("https://")) return null; // e.g. symbol-library refs
  const file = join(
    work,
    createHash("sha256").update(image.url).digest("hex").slice(0, 16),
  );
  if (!existsSync(file))
    try {
      execFileSync("curl", ["-sSfL", "--proto", "=https", "--max-time", "60", "-o", file, image.url]);
    } catch {
      console.warn(`Could not download ${image.url}`);
      return null;
    }
  return readFileSync(file);
}

const isPng = (b) => b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
const rasterType = (b) =>
  isPng(b) ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpeg" : b.subarray(0, 4).toString() === "GIF8" ? "gif" : null;
const isSvg = (b) => /<svg[\s>]/.test(b.toString());

// Writes assets/symbols/<hash>.png at most 256 px; false if not an image.
function writeSymbol(bytes, target) {
  if (isPng(bytes) && bytes.readUInt32BE(16) <= 256) {
    writeFileSync(target, bytes);
    return true;
  }
  const type = rasterType(bytes);
  if (!type && !isSvg(bytes)) return false;
  const svg = join(work, "symbol.svg");
  writeFileSync(
    svg,
    type // rsvg-convert scales rasters too when they are wrapped in an SVG
      ? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256"><image width="256" height="256" xlink:href="data:image/${type};base64,${bytes.toString("base64")}"/></svg>`
      : bytes,
  );
  execFileSync("rsvg-convert", ["-w", "256", "-h", "256", "-a", "-o", target, svg]);
  return true;
}

const manifest = read("manifest.json");
const sources = Object.values(manifest.paths.boards).map(read);
const known = new Set(sources.map((board) => String(board.id)));
const written = new Map(); // source hash -> usable
const credits = new Map();
let nonCommercial = false;
const boards = {};

for (const board of sources) {
  // CommuniKate's two spelling pages encode keys as labels. Other pages
  // use single letters as ordinary words or links to vocabulary folders.
  const ckSpelling = ["CommuniKate Spelling", "CommuniKate More Spelling"].includes(board.name);
  const duplicateX = ckSpelling && String(board.id) === "1_317"
    ? board.buttons.find((b) => String(b.id) === "14" && b.label === "x")
    : undefined;
  if (duplicateX) duplicateX.label = "z";
  if (ckSpelling) {
    for (const button of board.buttons) {
      if (button.load_board || button.action || button.actions?.length) continue;
      if (button.label === " ") {
        button.label = "space";
        button.action = ":space";
      } else if (button.label === "shift") button.action = ":shift";
      else if (/^[a-z?!]$/i.test(button.label)) button.action = "+" + button.label;
    }
  }
  const imageFor = {};
  for (const image of board.images ?? []) {
    // Same Mulberry alphabet and licence as the duplicated X. Source:
    // https://s3.amazonaws.com/opensymbols/libraries/mulberry/Z.svg
    const bytes = duplicateX && image.id === duplicateX.image_id
      ? readFileSync(new URL("./symbols/mulberry-z.svg", import.meta.url))
      : imageBytes(image);
    if (!bytes) continue;
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    if (!written.has(hash))
      written.set(hash, writeSymbol(bytes, join(out, `${hash}.png`)));
    if (!written.get(hash)) continue;
    imageFor[image.id] = hash;
    const type = image.license?.type || "licence not stated";
    if (/NC/i.test(type)) nonCommercial = true;
    const credit = `${image.license?.author_name?.trim() || "Unknown"} (${type})`;
    credits.set(credit, (credits.get(credit) ?? 0) + 1);
  }
  const buttons = board.buttons.filter((button) => {
    if (button.hidden) return false;
    const action = button.action ?? button.actions?.[0];
    if (
      action?.startsWith(":") &&
      !actions[action] &&
      !wordActions.has(action) &&
      !button.load_board
    )
      return false;
    // Word endings ("-s") only work with CoughDrop's inflection engine.
    if (/^-\w+$/.test(String(button.label ?? "").trim()) && !button.load_board)
      return false;
    // A tile with neither words nor a picture can't say anything: leave its
    // slot empty rather than keep an unlabelled button.
    return String(button.label ?? "").trim() || imageFor[button.image_id];
  });
  const kept = new Set(buttons.map((button) => String(button.id)));
  boards[board.id] = {
    id: String(board.id),
    name: board.name,
    grid: {
      rows: board.grid.rows,
      columns: board.grid.columns,
      order: board.grid.order.map((row) =>
        row.map((id) => (kept.has(String(id)) ? String(id) : null)),
      ),
    },
    buttons: buttons.map((button) => {
      const label = String(button.label ?? "").trim();
      const link = String(button.load_board?.id ?? "");
      const action = button.action ?? button.actions?.[0];
      return {
        id: String(button.id),
        label,
        vocalization: button.vocalization || spokenFixes[label],
        background_color: button.background_color,
        border_color: button.border_color,
        image_id: imageFor[button.image_id],
        load_board: known.has(link) ? { id: link } : undefined,
        action: actions[action],
        character: /^\+.$/u.test(action) ? action.slice(1) : undefined,
      };
    }),
  };
}

const root = read(manifest.root);
const lic = root.license ?? {};
const name = displayName || root.name;
const licence = `Boards: ${lic.type ?? "licence not stated"}, ${lic.author_name ?? "unknown author"}${lic.copyright_notice_url ? ` (${lic.copyright_notice_url})` : ""}. Symbols: mixed open licences${nonCommercial ? ", some non-commercial only" : ""}; see assets/symbols/CREDITS.md.`;
writeFileSync(
  join(setsDir, `${key}.ts`),
  `// Generated by scripts/import-obz.mjs. Do not edit; re-run the import.
import type { VocabularySet } from "..";
export const set: VocabularySet = ${JSON.stringify({ name, licence, rootBoard: String(root.id), boards })};
`,
);

// Everything below is rebuilt from all sets, so importing one set never
// drops another set's symbols or credits.
const keys = readdirSync(setsDir)
  .filter((file) => file.endsWith(".ts"))
  .map((file) => file.slice(0, -3))
  .sort();
const used = new Set();
for (const k of keys)
  for (const [, hash] of readFileSync(join(setsDir, `${k}.ts`), "utf8").matchAll(
    /"image_id":"([0-9a-f]{16})"/g,
  ))
    used.add(hash);
for (const file of readdirSync(out))
  if (/^[0-9a-f]{16}\.png$/.test(file) && !used.has(file.slice(0, 16)))
    rmSync(join(out, file));

writeFileSync(
  "shared/data/index.ts",
  `// Generated by scripts/import-obz.mjs. Do not edit; re-run the import.
// Shapes follow Open Board Format (https://www.openboardformat.org/docs).
${keys.map((k, i) => `import { set as set${i} } from "./sets/${k}";`).join("\n")}

export type BoardButton = {
  id: string;
  label: string;
  vocalization?: string;
  background_color?: string;
  border_color?: string;
  image_id?: string;
  load_board?: { id: string };
  /** Acts on the message instead of adding a word. */
  action?: "clear" | "backspace" | "space" | "shift";
  /** Character inserted by a spelling key (OBF +x). */
  character?: string;
};
export type Board = {
  id: string;
  name: string;
  grid: { rows: number; columns: number; order: (string | null)[][] };
  buttons: BoardButton[];
};
export type VocabularySet = {
  name: string;
  licence: string;
  rootBoard: string;
  boards: Record<string, Board>;
};
export const sets: Record<string, VocabularySet> = {
${keys.map((k, i) => `  ${JSON.stringify(k)}: set${i},`).join("\n")}
};
export const defaultSet = ${JSON.stringify(keys.includes(defaultSet) ? defaultSet : keys[0])};
/** The chosen vocabulary, or the default one when the saved key is not bundled. */
export function vocabularyFor(key: string): VocabularySet {
  return sets[key] ?? set0;
}
`,
);
// Kept apart from the board data so tests can load the boards without Metro.
writeFileSync(
  "native/symbols.ts",
  `// Generated by scripts/import-obz.mjs. Do not edit; re-run the import.
export const symbols: Record<string, number> = {
${[...used].sort().map((hash) => `  "${hash}": require("../assets/symbols/${hash}.png"),`).join("\n")}
};
`,
);

const creditsFile = join(out, "CREDITS.md");
const sections = new Map(
  (existsSync(creditsFile) ? readFileSync(creditsFile, "utf8") : "")
    .split(/^(?=## )/m)
    .map((section) => [section.match(/^## ([a-z0-9-]+):/)?.[1], section])
    .filter(([k]) => k && k !== key && keys.includes(k)),
);
sections.set(
  key,
  `## ${key}: ${name}

Boards: ${root.name} set, ${sources.length} boards, by ${lic.author_name} (${lic.type}, ${lic.copyright_notice_url}).

Symbols, by author and licence (number of uses):

${[...credits]
  .sort((a, b) => b[1] - a[1])
  .map(([credit, count]) => `- ${credit}: ${count}`)
  .join("\n")}

`,
);
writeFileSync(
  creditsFile,
  `# Vocabulary and symbol credits

${keys.map((k) => sections.get(k)?.trimEnd()).filter(Boolean).join("\n\n")}\n`,
);
console.log(`${key}: ${sources.length} boards, ${written.size} symbols; ${used.size} symbols across ${keys.length} sets → ${out}`);
