#!/usr/bin/env node
// How soon the site's menu works and its river is drawn, and how long the page stops for while the player starts.
// node tools/unity/start.mjs [megabits a second, or 0 for as fast as it comes] [visits] [three or unity]
// macOS keeps the graphics programs a browser has compiled, whatever its profile, so only the first run is a first visit.
// To see one again, set CHROME to a copy of the browser with another bundle identifier.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { resolve } from "node:path";

process.env.TOMTOM_UNITY = "1";
const [speed = 0, visits = 3] = process.argv.slice(2, 4).map(Number), only = process.argv[4];
const server = await preview({ build: { outDir: resolve(".artifacts/unity-port/site") }, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const browser = await chromium.launch({ ...process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const engine of only ? [only] : ["three", "unity"]) for (let visit = 0; visit < visits; visit++) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage(), session = await context.newCDPSession(page);
    if (speed) {
      await session.send("Network.enable");
      await session.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: speed * 125_000, uploadThroughput: speed * 125_000 });
    }
    await page.addInitScript(() => {
      const marks = window.__marks = { stops: [] };
      let last = 0;
      const look = now => {
        // A gap between frames is a stop, whichever part of the browser held it up.
        if (last && now - last > 100) marks.stops.push([Math.round(last), Math.round(now - last)]);
        last = now;
        if (!marks.menu && window.__tomtom && document.querySelector("#sail")?.getClientRects().length) marks.menu = now;
        if (!marks.river && window.__tomtom?.environment().ready && window.__tomtom.frames() > 0) marks.river = now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    // The first visit fills the browser's cache; the second page load finds it there.
    for (const load of ["first", "again"]) {
      if (load === "first") await page.goto(`${server.resolvedUrls.local[0]}?engine=${engine}`);
      else await page.reload();
      await page.waitForFunction(() => window.__marks.river, null, { timeout: 120_000 });
      await page.waitForTimeout(1200);
      const { menu, river, stops } = await page.evaluate(() => window.__marks);
      const bytes = await page.evaluate(() => performance.getEntriesByType("resource").reduce((sum, r) => sum + r.transferSize, 0));
      const { metrics } = await session.send("Performance.enable").then(() => session.send("Performance.getMetrics"));
      const heap = metrics.find(m => m.name === "JSHeapUsedSize").value;
      console.log(engine, load, "menu", Math.round(menu), "river", Math.round(river), "ms; fetched", (bytes / 1e6).toFixed(1), "MB; heap",
        Math.round(heap / 1e6), "MB; stops", JSON.stringify(stops));
    }
    await context.close();
  }
} finally { await browser.close(); await server.close(); }
