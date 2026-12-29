// Says which sources the kept Unity player was built from, so that a test can tell when it needs building again.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";

/** The player's own code, shaders and artwork maker, and the packet the page sends it. Generated scenery is left out. */
const SOURCES = ["unity/Assets", "unity/Packages", "unity/ProjectSettings/ProjectVersion.txt", "unity/Web/packet.ts", "tools/unity/author.ts"];
const SKIP = /^unity\/Assets\/Generated($|\/|\.meta$)|(^|\/)\.DS_Store$/;

function* files(path) {
  if (SKIP.test(path)) return;
  if (!statSync(path).isDirectory()) return yield path;
  for (const name of readdirSync(path).sort()) yield* files(path + "/" + name);
}

export function sourceStamp() {
  const hash = createHash("sha256");
  for (const root of SOURCES) for (const file of files(root)) {
    const content = readFileSync(file);
    // Line endings can differ between checkouts.
    hash.update(file + "\0").update(file.endsWith(".png") ? content : content.toString("utf8").replaceAll("\r\n", "\n")).update("\0");
  }
  return hash.digest("hex");
}
