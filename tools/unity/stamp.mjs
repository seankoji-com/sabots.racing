// Says which sources the kept Unity player was built from, so that a test can tell when it needs building again.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";

/** Include the shared river art consumed by the baker. The scene file
 * itself is a generated intermediate and never enters the checkout. */
const SOURCES = [
  "unity/Assets", "unity/Packages", "unity/ProjectSettings/ProjectVersion.txt", "unity/Web/packet.ts", "src/sim/party.ts", "unity/Web/encounters.ts", "tools/unity/nature.ts", "tools/unity/mammals.ts", "tools/unity/flight.ts", "unity/Web/flight.ts",
  "tools/unity/author.ts", "src/render/environment", "src/render/craft/club-fleet.ts", "src/render/world.ts",
  "public/environment/lane-cove.json", "public/environment/lane-cove.bin",
  ...["canopy", "clouds", "frontages", "spires"].map(name => `public/environment/river-${name}.webp`),
];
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
    hash.update(file + "\0").update(/\.(?:png|webp|bin)$/.test(file) ? content : content.toString("utf8").replaceAll("\r\n", "\n")).update("\0");
  }
  return hash.digest("hex");
}
