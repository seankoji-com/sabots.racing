#!/usr/bin/env node
// Takes the Mac App Store's pictures, 2880 × 1800, into docs/mac: npm run build:site && node tools/mac-shots.mjs [FOLDER]
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { preview } from "vite";

process.env.TOMTOM_UNITY = "1";
mkdirSync("docs/mac", { recursive: true });
const server = await preview({ build: { outDir: process.argv[2] ?? "dist" }, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const at = tick => page => page.waitForFunction(tick => window.__tomtom.state().tick >= tick, tick, { timeout: 120_000 });
const race = course => async page => {
  await page.locator("#sail").click();
  await page.locator("#" + course).click();
  await page.locator("#brief-start").click();
};
/** A race somebody once sailed well. */
const sailed = JSON.parse(readFileSync("tests/fixtures/learn-script.json", "utf8"));
/** Where to stop for each picture, in the order the listing shows them. */
const shots = {
  "1-race": [page => page.evaluate(events => window.__tomtom.replay(events, { startMode: "learn" }), sailed), at(7000)],
  "2-fleet": [race("river"), at(620)],
  "3-home": [page => page.waitForTimeout(1500)],
  "4-harbour": [async page => {
    await page.locator("#free-open").click();
    await page.locator('#outing button[data-wind="9"]').click();
    await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom) && window.__tomtom.state().freeSail && window.__tomtom.environment().ready, null, { timeout: 60_000 });
  }, at(500)],
  "5-boats": [page => page.locator("#choose-boat").click(), page => page.waitForTimeout(1500)],
};
try {
  for (const [name, steps] of Object.entries(shots)) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(server.resolvedUrls.local[0] + "?sharp=1");
    await page.waitForFunction(() => window.__tomtom?.environment().ready && window.__tomtom.frames() > 10, null, { timeout: 60_000 });
    // The page's fade from the still picture.
    await page.waitForTimeout(800);
    for (const step of steps) await step(page);
    await page.screenshot({ path: `docs/mac/${name}.jpg`, type: "jpeg", quality: 90 });
    console.log(name);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
