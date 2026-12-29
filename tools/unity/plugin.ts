// Puts the Unity player into the website's build (TOMTOM_UNITY=1), so that the page can choose which player draws the
// river. The player itself is built on a licensed computer and kept in unity/Player: see unity/README.md.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import type { Plugin } from "vite";

const ID = "virtual:unity-player";
const TYPES = { data: "application/octet-stream", wasm: "application/wasm", js: "text/javascript", webp: "image/webp" } as const;

export function unityPlayer(directory = "unity/Player"): Plugin {
  const at = (name: string) => resolve(directory, name);
  /** Served path to the file kept for it, and whether that is packed. */
  const files = new Map<string, { path: string; packed: boolean; type: string }>();
  let bytes = 0;
  function add(name: string, packed: boolean) {
    const path = at(packed ? name + ".br" : name);
    if (!existsSync(path)) throw new Error(`${path} is missing. Build the Unity player first: see unity/README.md`);
    const content = readFileSync(path), dot = name.lastIndexOf(".");
    const hash = createHash("sha256").update(content).digest("hex").slice(0, 12);
    // `.br` tells the server to say how the file is packed. Names change with what is in them, so they are kept for good.
    const served = `assets/unity/${name.slice(0, dot)}-${hash}${name.slice(dot)}${packed ? ".br" : ""}`;
    files.set("/" + served, { path, packed, type: TYPES[name.slice(dot + 1) as keyof typeof TYPES] });
    if (packed) bytes += brotliDecompressSync(content).length;
    return served;
  }
  const player = {
    data: add("engine.data", true), wasm: add("engine.wasm", true), framework: add("engine.framework.js", true),
    loader: add("engine.loader.js", false), bytes,
    still: { morning: add("river-morning.webp", false), afternoon: add("river-afternoon.webp", false), evening: add("river-evening.webp", false) },
  };
  const serve: NonNullable<Extract<Plugin["configureServer"], (...args: never[]) => unknown>> = server => {
    server.middlewares.use((request, response, next) => {
      const file = files.get(request.url?.split("?")[0] ?? "");
      if (!file) return next();
      response.setHeader("Content-Type", file.type);
      if (file.packed) response.setHeader("Content-Encoding", "br");
      response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      response.end(readFileSync(file.path));
    });
  };
  return {
    name: "unity-player",
    config: () => ({ define: { __UNITY_PLAYER__: "true" } }),
    resolveId: id => id === ID ? "\0" + ID : undefined,
    load: id => id === "\0" + ID ? "export default " + JSON.stringify({ ...player, bytes }) : undefined,
    transformIndexHtml: { order: "pre", handler(html) {
      if (!html.includes('src="/src/main.ts"')) throw new Error("The page's entry point has changed");
      return html.replace('src="/src/main.ts"', 'src="/src/start.ts"');
    } },
    configureServer: serve,
    configurePreviewServer: serve as Plugin["configurePreviewServer"],
    generateBundle() {
      for (const [served, { path }] of files) this.emitFile({ type: "asset", fileName: served.slice(1), source: readFileSync(path) });
    },
  };
}
