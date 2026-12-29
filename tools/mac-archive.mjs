#!/usr/bin/env node
// Archives the Mac app: node tools/mac-archive.mjs ARCHIVE_PATH [VERSION BUILD_NUMBER]
//
// Run `npm run build:site` first. The archive is signed only for this Mac, which records the sandbox entitlements for
// `xcodebuild -exportArchive` to keep when it signs for the App Store. See docs/mac.md.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";

const [archive, version, build] = process.argv.slice(2);
if (!archive || !version !== !build) throw new Error("Usage: node tools/mac-archive.mjs ARCHIVE_PATH [VERSION BUILD_NUMBER]");
const game = resolve("mac/Game"), unity = resolve(game, "assets/unity");
rmSync(game, { recursive: true, force: true });
cpSync("dist", game, { recursive: true });
if (!existsSync(unity)) throw new Error("dist has no Unity player. Run `npm run build:site` first");
// No web server is there to say how these are packed. The store packs the whole app anyway.
for (const name of readdirSync(unity).filter(name => name.endsWith(".br"))) {
  const file = resolve(unity, name);
  writeFileSync(file, brotliDecompressSync(readFileSync(file)));
}

execFileSync("xcodebuild", ["archive", "-project", "mac/SabotsRacing.xcodeproj", "-scheme", "SabotsRacing", "-configuration", "Release",
  "-destination", "generic/platform=macOS", "-derivedDataPath", ".artifacts/mac-build", "-archivePath", archive, "-quiet",
  ...version ? [`MARKETING_VERSION=${version}`, `CURRENT_PROJECT_VERSION=${build}`] : []], { stdio: "inherit" });
const app = resolve(archive, "Products/Applications/sabots.racing.app");
execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
if (!execFileSync("codesign", ["-d", "--entitlements", "-", "--xml", app], { stdio: ["ignore", "pipe", "ignore"] }).includes("app-sandbox"))
  throw new Error("The app has lost its sandbox entitlement");
console.log("Archived", app);
