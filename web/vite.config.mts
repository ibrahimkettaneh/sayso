import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwind from "tailwindcss";
import { defineConfig, type Plugin } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const symbols = join(here, "../assets/symbols");
const out = join(here, "../dist-web");

/**
 * The 2,800 tile pictures are plain files next to the app, not modules:
 * served from assets/symbols while developing, copied into the build after.
 * The build also lists every file for the offline cache and stamps the worker.
 */
function saysoAssets(): Plugin {
  return {
    name: "sayso-assets",
    configureServer(server) {
      server.middlewares.use("/symbols", (request, response, next) => {
        const name = /^\/([0-9a-f]{1,64}\.png)(?:\?.*)?$/.exec(
          request.url ?? "",
        )?.[1];
        const file = name ? join(symbols, name) : "";
        if (!file || !existsSync(file)) return next();
        response.setHeader("Content-Type", "image/png");
        createReadStream(file).pipe(response);
      });
    },
    async closeBundle() {
      if (!existsSync(join(out, "index.html"))) return;
      await cp(symbols, join(out, "symbols"), {
        recursive: true,
        filter: (source) => source === symbols || source.endsWith(".png"),
      });
      await writeFile(join(out, ".nojekyll"), "");
      const files: string[] = [];
      const walk = async (directory: string): Promise<void> => {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const path = join(directory, entry.name);
          if (entry.isDirectory()) await walk(path);
          else files.push(`./${relative(out, path)}`);
        }
      };
      await walk(out);
      const list = files
        .filter(
          (file) =>
            !["./sw.js", "./precache.json", "./.nojekyll"].includes(file),
        )
        .sort();
      await writeFile(join(out, "precache.json"), JSON.stringify(list));
      // The cache is named after what it holds, so any changed file gives
      // installed phones a fresh cache. Symbols are already named by content.
      const hash = createHash("sha256").update(JSON.stringify(list));
      for (const file of list)
        if (!file.startsWith("./symbols/"))
          hash.update(await readFile(join(out, file)));
      const stamp = hash.digest("hex").slice(0, 12);
      const worker = join(out, "sw.js");
      await writeFile(
        worker,
        (await readFile(worker, "utf8")).replace("sayso-dev", `sayso-${stamp}`),
      );
      console.log(
        `\nSayso web: ${list.length} files, offline cache sayso-${stamp}`,
      );
    },
  };
}

export default defineConfig({
  root: here,
  // Relative, so one build works at any address: a sub-path on a static host, or the top of a domain.
  base: "./",
  plugins: [react(), saysoAssets()],
  css: {
    postcss: {
      plugins: [tailwind({ config: join(here, "tailwind.config.js") })],
    },
  },
  build: { outDir: out, emptyOutDir: true, target: ["safari15", "chrome100"] },
  server: { port: 5173, strictPort: true },
});
