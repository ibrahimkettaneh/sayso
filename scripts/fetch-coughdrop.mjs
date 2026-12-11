// Usage: node scripts/fetch-coughdrop.mjs <board-key> <new-empty-dir>
// e.g.   node scripts/fetch-coughdrop.mjs vocal-flair/vocal-flair-40 /tmp/vf40
// Downloads a public CoughDrop board and every board it links to as .obf
// files (CoughDrop's .obz export is broken server-side), then writes a
// manifest.json so the folder looks like an extracted .obz for import-obz.mjs.
// Only JSON is saved; nothing downloaded is executed.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [rootKey, dir] = process.argv.slice(2);
if (!rootKey || !dir)
  throw new Error("Usage: node scripts/fetch-coughdrop.mjs <board-key> <dir>");
mkdirSync(dir, { recursive: true });
if (readdirSync(dir).length) throw new Error(`${dir} is not empty`);

const api = "https://app.mycoughdrop.com/api/v1";
const validKey = /^[\w-]+\/[\w-]+$/;
const validId = /^\w+$/;
const keyOf = (link) =>
  String(link?.url ?? "").match(
    /^https:\/\/app\.mycoughdrop\.com\/([\w-]+\/[\w-]+)$/,
  )?.[1];

async function json(url, init, tries = 8) {
  const response = await fetch(url, init);
  if (response.status === 429 && tries > 1) {
    await new Promise((done) => setTimeout(done, 15000));
    return json(url, init, tries - 1);
  }
  if (response.status === 404 && init) return null; // deleted board
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function download(key) {
  const started = await json(`${api}/boards/${key}/download?type=obf`, {
    method: "POST",
  });
  if (!started) return console.warn(`Skipped missing board ${key}`);
  let { progress } = started;
  while (progress.status === "pending" || progress.status === "started") {
    await new Promise((done) => setTimeout(done, 2000));
    ({ progress } = await json(progress.status_url));
  }
  const url = progress.result?.download_url;
  if (!url?.startsWith("https://")) throw new Error(`${key}: export failed`);
  return json(url);
}

const paths = {};
const seen = new Set([rootKey]);
let queue = [rootKey];
let rootId;
// ponytail: hard cap so a link loop into the wider CoughDrop library stops.
while (queue.length && Object.keys(paths).length < 400) {
  const batch = queue.splice(0, 4);
  for (const board of await Promise.all(batch.map(download))) {
    if (!board) continue;
    const id = String(board.id);
    if (!validId.test(id)) throw new Error(`Unsafe board id: ${id}`);
    rootId ??= id;
    paths[id] = `boards/${id}.obf`;
    mkdirSync(join(dir, "boards"), { recursive: true });
    writeFileSync(join(dir, paths[id]), JSON.stringify(board));
    for (const button of board.buttons ?? []) {
      const key = keyOf(button.load_board);
      if (key && validKey.test(key) && !seen.has(key)) {
        seen.add(key);
        queue.push(key);
      }
    }
  }
  console.log(`${Object.keys(paths).length} boards, ${queue.length} queued`);
}
if (queue.length) throw new Error("Stopped at 400 boards");
writeFileSync(
  join(dir, "manifest.json"),
  JSON.stringify({
    format: "open-board-0.1",
    root: paths[rootId],
    paths: { boards: paths },
  }),
);
