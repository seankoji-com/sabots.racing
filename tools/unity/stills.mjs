#!/usr/bin/env node
// Takes the pictures of the river that stand behind the menu while the Unity player is fetched. Needs cwebp.
import { chromium } from "@playwright/test";
import { build, preview } from "vite";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

process.env.TOMTOM_UNITY = "1";
const outDir = resolve(".artifacts/unity-port/stills");
await build({ build: { outDir, emptyOutDir: true }, logLevel: "error" });
const server = await preview({ build: { outDir }, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
// Stills are frozen. They don't need a physical GPU or three simultaneous
// copies of the whole river on a build host.
const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
] });
try {
  for (const time of ["morning", "afternoon", "evening"]) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("pageerror", error => console.error(error.message));
    page.on("console", line => { if (line.type() === "error") console.error(line.text()); });
    await page.goto(`${server.resolvedUrls.local[0]}?engine=unity&time=${time}&fixedDpr=1`);
    await page.waitForFunction(() => window.tomTomUpdate);
    // No boat, as the sailor may have chosen another: it is put under the river, out of sight.
    await page.evaluate(() => {
      const update = window.tomTomUpdate, height = 65;
      window.tomTomUpdate = packet => {
        const version = update(packet);
        if (version) packet[height] = -60;
        return version;
      };
    });
    await page.addStyleTag({ content: `body > :not(#scene) { display:none !important }
      #scene { position:fixed !important; inset:0 !important; width:100% !important; height:100% !important }` });
    await page.waitForFunction(() => window.__tomtom?.unity && window.__tomtom.environment().ready &&
      window.__tomtom.frames() > 8, null, { timeout: 150_000 });
    const png = resolve(outDir, `river-${time}.png`);
    await page.screenshot({ path: png });
    execFileSync("cwebp", ["-quiet", "-q", "72", png, "-o", resolve("unity/Player", `river-${time}.webp`)]);
    await context.close();
  }
} finally { await browser.close(); await server.close(); }
console.log("River pictures taken");
