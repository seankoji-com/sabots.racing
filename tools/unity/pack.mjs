#!/usr/bin/env node
// Packs a finished Unity Web build into unity/Player, which is what the website serves. Run by release.mjs.
// `--quick` packs it loosely in a few seconds, to look at. Pack it properly before keeping it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gunzipSync } from "node:zlib";

const from = resolve(".artifacts/unity-port/engine/Build"), to = resolve("unity/Player");
mkdirSync(to, { recursive: true });
const squeeze = promisify(brotliCompress);
const quick = process.argv.includes("--quick");
await Promise.all(["engine.data", "engine.wasm", "engine.framework.js"].map(async name => {
  const content = gunzipSync(readFileSync(resolve(from, name + ".gz")));
  const small = await squeeze(content, { params: {
    [constants.BROTLI_PARAM_QUALITY]: quick ? 5 : 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: content.length } });
  writeFileSync(resolve(to, name + ".br"), small);
  console.log(name, content.length, "to", small.length, "bytes");
}));
writeFileSync(resolve(to, "engine.loader.js"), readFileSync(resolve(from, "engine.loader.js")));
// What release.mjs noted as Unity began, so that a later edit can't pass for part of this build.
const builtFrom = JSON.parse(readFileSync(resolve(from, "../built-from.json"), "utf8"));
writeFileSync(resolve(to, "built-from.json"), JSON.stringify({ ...builtFrom, quick: quick || undefined }, null, 2) + "\n");

// The site needs a picture for each time of day before the player can be opened to take them.
const blank = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
for (const time of ["morning", "afternoon", "evening"]) {
  const still = resolve(to, `river-${time}.webp`);
  if (!existsSync(still)) writeFileSync(still, blank);
}
execFileSync(process.execPath, ["tools/unity/stills.mjs"], { stdio: "inherit" });
