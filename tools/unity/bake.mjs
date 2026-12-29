#!/usr/bin/env node
// Run the game's authoring code in a real Canvas/GLTF environment, without drawing the game.
// Geometry and paint are imported as Unity assets by Assets/Editor/ImportRegatta.cs.
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(".artifacts/unity-port");
mkdirSync(directory, { recursive: true });
const server = await createServer({
  configFile: false, logLevel: "error", server: {
    host: "127.0.0.1", port: 0, ws: false, hmr: false, watch: null,
  },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", args: [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  ] });
  const page = await browser.newPage();
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") failures.push(message.text());
    if (message.type() === "log") console.log(message.text());
  });
  await page.route("**/regatta.html", route => route.fulfill({
    status: 200, contentType: "text/html", body: '<!doctype html><meta charset="utf-8">',
  }));
  await page.goto(server.resolvedUrls.local[0] + "regatta.html");
  const parts = [];
  let bytes = 0;
  await page.exposeFunction("writeRegatta", data => {
    const chunk = Buffer.from(data, "base64");
    parts.push(chunk);
    bytes += chunk.length;
  });
  const catalog = await page.evaluate(async () => (await import("/tools/unity/author.ts")).author());
  if (failures.length) throw Error(failures.join("\n"));
  if (bytes !== catalog.size) throw Error("Incomplete regatta");
  const header = Buffer.from(JSON.stringify(catalog));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  writeFileSync(resolve(directory, "regatta.bin"), Buffer.concat([length, header, ...parts]));
  console.log(catalog.meshes.length, "meshes,", catalog.maps.length, "paint maps,", bytes, "bytes");
} finally {
  await browser?.close();
  await server.close();
}
