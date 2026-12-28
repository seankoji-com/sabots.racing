#!/usr/bin/env node
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";

const outDir = resolve(".artifacts/unity-port/smoke");
const server = await preview({ configFile: false, build: { outDir },
  preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", args: process.platform === "darwin"
    ? ["--use-angle=metal", "--enable-gpu"]
    : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 800 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (/exception|abort|failed to|error:/i.test(m.text())) errors.push(m.text().slice(0, 220));
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => {
    const canvas = document.querySelector("canvas");
    return canvas && document.querySelector("#unity-loading-bar")?.style.display === "none";
  }, null, { timeout: 90000 });
  // The white triangular sail must be in front of the exact clear colour. A loader or splash screen fails.
  const capture = async () => {
    const png = await page.locator("canvas").screenshot({ path: resolve(outDir, "test.png") });
    return page.evaluate(async encoded => {
    const source = new Image();
    source.src = "data:image/png;base64," + encoded;
    await source.decode();
    const context = document.createElement("canvas").getContext("2d");
    context.drawImage(source, 0, 0, 100, 100);
    const pixel = (x, y) => [...context.getImageData(x, y, 1, 1).data];
    return { sky: pixel(8, 5), sail: pixel(46, 54), size: [source.width, source.height] };
    }, png.toString("base64"));
  };
  let result;
  await expect.poll(async () => {
    result = await capture();
    return result.sky;
  }, { timeout: 30000 }).toEqual([26, 78, 112, 255]);
  console.log(result, errors);
  if (errors.length || result.sail.slice(0, 3).some(x => x < 244) ||
      [26, 78, 112].some((x, i) => Math.abs(x - result.sky[i]) > 3))
    throw Error("Web sail test failed");
  writeFileSync(resolve(outDir, "test.json"), JSON.stringify(result));
} finally { await browser?.close(); await server.close(); }
