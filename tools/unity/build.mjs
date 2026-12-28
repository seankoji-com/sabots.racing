#!/usr/bin/env node
import { build } from "vite";
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { resolve } from "node:path";

// Use the existing game shell, styles and HUD with the Unity Web entry point.
const root = resolve(".artifacts/unity-port");
const player = resolve(root, "player");
const assets = resolve(root, "engine/Build");
for (const ext of ["wasm", "framework.js", "data", "loader.js"]) {
  if (!existsSync(resolve(assets, "engine." + ext))) throw Error("Build the Unity Web player first");
}
await build({
  base: "./", configFile: false, publicDir: false,
  plugins: [{
    name: "tom-tom-web",
    transformIndexHtml: { order: "pre", handler(html) {
      if (!html.includes('src="/src/main.ts"')) throw Error("Entry point has changed");
      return html.replace('src="/src/main.ts"', 'src="/unity/Web/main.ts"')
        .replace('href="/lane-cove-river-view.jpg"', 'href="./lane-cove-river-view.jpg"');
    } },
    generateBundle(_, bundle) {
      for (const asset of Object.values(bundle))
        if (asset.type === "asset" && asset.fileName.endsWith(".css"))
          asset.source = String(asset.source).replaceAll("url(/fleet/", "url(../fleet/");
      const js = Object.values(bundle).filter(b => b.type === "chunk");
      if (js.some(b => b.code.includes("WebGLRenderer:"))) throw Error("Unexpected second 3D renderer");
    },
  }],
  // file:// cannot resolve a lazily imported sibling when the game is inlined.
  build: { outDir: player, emptyOutDir: true, chunkSizeWarningLimit: 820,
    rolldownOptions: { output: { codeSplitting: false } } },
});
// Check the final styles too. The player can live under a subdirectory.
for (const name of readdirSync(resolve(player,"assets"))) {
  if (!name.endsWith(".css")) continue;
  const path = resolve(player,"assets",name);
  const css = readFileSync(path,"utf8");
  if (/url\(["']?\//.test(css)) throw Error("Absolute asset URL in "+name);
}
cpSync(assets, resolve(player,"Build"), { recursive: true });
for (const file of ["credits.html","privacy.html","support.html","lane-cove-river-view.jpg",
  "fleet/river.jpg","sailor.glb","lilita-one-license.txt","nunito-license.txt"])
  cpSync(resolve("public",file), resolve(player,file));
const credits = resolve(player,"credits.html");
const original = readFileSync(credits,"utf8");
const notice = original.replace("The game draws its 3D scene with",
  "Unity renders Lane Cove. The game uses maths and scene data from")
  .replaceAll("https://github.com/mrdoob/three.js/blob/dev/LICENSE","three-license.txt");
if (!notice.includes("Unity renders Lane Cove") || !notice.includes('href="three-license.txt"'))
  throw Error("Review the game credits before packaging");
writeFileSync(credits,notice);
cpSync(resolve("node_modules/three/LICENSE"),resolve(player,"three-license.txt"));
for (const file of ["lane-cove.bin", "lane-cove.json"])
  cpSync(resolve("public/environment",file), resolve(player,"environment",file));
const terrain = resolve(player,"environment/lane-cove.bin");
writeFileSync(terrain+".gz", gzipSync(readFileSync(terrain), {level:9}));
// The data, wasm and loader must all come from the same build.
for (const name of readdirSync(resolve(player,"Build")))
  if (!name.startsWith("engine.")) throw new Error("Unexpected Unity output " + name);
console.log("Unity Web player ready in", player);
