#!/usr/bin/env node
// Usage: node tools/unity/bench.mjs three sprint run01   (see unity/README.md)
// Both players come from the one site build, `npm run build:site -- --outDir .artifacts/unity-port/site`.
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { cpus, loadavg, totalmem, release } from "node:os";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { scenario, checkTrack, archiveRace } from "./scenario.mjs";
import { checkRun, frameStats } from "./metrics.mjs";
import { installTimer } from "./gpu.mjs";
import { settle, sample, utilisation } from "./host.mjs";

const [engine, id, name, action = "time", size = "1280x720"] = process.argv.slice(2);
if (!["three", "unity"].includes(engine) || !/^[a-zA-Z0-9_-]+$/.test(name || "") ||
    !["time", "auto", "gpu", "stills"].includes(action) || !/^\d+x\d+$/.test(size))
  throw new Error("Expected three|unity sprint|fleet label [time|auto|gpu|stills] [1280x720]");
const [width, height] = size.split("x").map(Number);
const base = resolve(".artifacts/unity-port");
const outDir = resolve(base, "site");
const result = resolve(base, "results", [name, engine, id, size].join("-"));
const index = readFileSync(resolve(outDir, "index.html"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
// Include every bundle and public asset, including unhashed terrain and textures.
const files = readdirSync(outDir,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile())
  .map(entry=>resolve(entry.parentPath,entry.name).slice(outDir.length+1)).sort();
const buildHash = hash(JSON.stringify(files.map(path=>[path,hash(readFileSync(resolve(outDir,path)))])));
const race = await scenario(id);
mkdirSync(resolve(base, "results"), {recursive:true});
archiveRace(resolve(base,"results"),race);
const warmup = Number(process.env.WARMUP || 5), seconds = Number(process.env.SECONDS_MEASURED || 30);
const startTick = Math.round(warmup * 60), endTick = Math.round((warmup + seconds) * 60);
if (!(warmup >= 1 && seconds >= 1 && endTick < race.track.length)) throw new Error("Invalid replay duration");
const params = new URLSearchParams({quality:"high", sharp:"1", fixedDpr:"1", touch:"0", telemetry:"0", engine});
if (process.env.DAYLIGHT) params.set("time", process.env.DAYLIGHT);
if (action === "auto") {
  params.delete("quality"); params.delete("sharp"); params.delete("fixedDpr");
}
if (process.env.UNITY_QUALITY && action !== "auto") params.set("preset", process.env.UNITY_QUALITY);
const shots = (process.env.SHOTS || "240,1080,1720,2400").split(",").map(Number);
if (shots.some((n,i) => !Number.isInteger(n) || n <= (shots[i-1] ?? 120) || n > race.track.length))
  throw new Error("Expected increasing capture ticks within the replay");
const gate = action === "stills" ? [] : await settle();
// Re-running a label must never replace an earlier set of samples or photographs.
mkdirSync(result);
const startLoad = loadavg();
process.env.TOMTOM_UNITY = "1";
const server = await preview({
  build: { outDir }, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error",
});
let browser;
try {
  // Use a single isolated, hardware-accelerated Chrome instance on the test Mac.
  browser = await chromium.launch({ channel: "chrome", headless: true,
    args: process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"]
      : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  if (action === "gpu") await page.addInitScript(installTimer,{first:startTick,last:endTick});
  await page.addInitScript(() => {
    const ready = () => {
      const g = window.__tomtom;
      if (g?.environment().ready && g.frames() > 0 && !document.querySelector("#dock").inert)
        window.__readyMs = performance.now();
      else requestAnimationFrame(ready);
    };
    requestAnimationFrame(ready);
  });
  const errors = [];
  page.on("pageerror", e => { console.error(e.message); errors.push(e.message); });
  page.on("console", m => {
    if (m.type() === "error" || /Exception:|Shader error|InternalError|failed to compile/i.test(m.text())) {
      console.error(m.text().slice(0, 600)); errors.push(m.text().slice(0, 800));
    }
  });
  // A clock for photographs only. No interception or clock change in timed runs.
  if (action === "stills") await page.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window);
    let last = 0, clock = 0, held = false, target = 0, queue = [], step = 0;
    // Keep time at zero during loading. Asset download time must not change
    // the camera phase or the water in a supersampled reference.
    window.__raceTime = 0;
    const gl = WebGL2RenderingContext.prototype;
    const storage = gl.renderbufferStorageMultisample;
    const msaa = new Map();
    gl.renderbufferStorageMultisample = function(target, samples, format, width, height) {
      msaa.set([samples,format,width,height].join(","), {samples,format,width,height});
      return storage.call(this,target,samples,format,width,height);
    };
    window.__multisampling = () => [...msaa.values()];
    window.requestAnimationFrame = fn => raf(real => {
      if (held) { queue.push(fn); return; }
      if (target && real !== last) {
        const left = target - window.__tomtom.state().tick;
        step += Math.min(5, Math.max(0, left));
        clock = (step + .5) * 1000 / 60;
      }
      last = real;
      window.__raceTime = clock;
      fn(clock);
      if (target && window.__tomtom.state().tick >= target) held = true;
    });
    window.__nextShot = tick => {
      target = tick;
      held = false;
      for (const fn of queue.splice(0)) requestAnimationFrame(fn);
    };
  });
  const url = server.resolvedUrls.local[0] + "?" + params;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(photo => window.__tomtom?.environment().ready && window.__tomtom.frames() > (photo ? 0 : 12),
    action === "stills", { polling: 50, timeout: 150000 });
  // The dock only uses the right of the screen. Check the race's actual drawing buffer.
  const replay = { options: race.options, events: race.events };
  await page.evaluate(r => window.__tomtom.replay(r.events, r.options), replay);
  if (action === "stills") await page.evaluate(() => window.__nextShot(120));
  await page.waitForFunction(() => window.__tomtom.state().tick > 90 &&
    window.__tomtom.liveries().rivals.every(r => r.ready), null, { polling: 50, timeout:60000 });
  if (action === "stills") await page.waitForFunction(() => window.__tomtom.state().tick === 120, null, {polling:50});
  const meta = await page.evaluate(() => {
    const game = window.__tomtom;
    const canvas = document.querySelector("#scene"), gl = canvas.getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const resources = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]
      .filter(r => new URL(r.name).origin === location.origin)
      .map(r => ({ path:new URL(r.name).pathname, body:r.encodedBodySize, decoded:r.decodedBodySize }));
    return {
      runtime: game.unity ? "unity" : "three", gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown",
      quality: game.quality,
      width: gl?.drawingBufferWidth, height: gl?.drawingBufferHeight, ratio: game.pixelRatio(),
      userAgent: navigator.userAgent, dpr: devicePixelRatio, config: game.unity?.() ?? game.environment(),
      context:gl?.getContextAttributes(), samples:gl?.getParameter(gl.SAMPLES),
      renderbuffers:window.__multisampling?.(), timerQuery:!!gl?.getSupportedExtensions().includes("EXT_disjoint_timer_query_webgl2"),
      readyMs: window.__readyMs, resources, loadedBytes:resources.reduce((total,r) => total+r.body,0),
    };
  });
  if (meta.runtime !== engine) throw new Error("Unexpected player: " + meta.runtime);
  if (action !== "auto" && meta.quality !== "high") throw new Error("Expected high picture quality");
  Object.assign(meta, {engine, id, name, action, requested:[width, height], expected:race.expected, startTick, endTick,
    date: new Date().toISOString(), cpu: cpus()[0].model, platform: process.platform, release:release(),
    memory:totalmem(), browser:browser.version(), startLoad, gate, buildHash, indexHash:hash(index),
    replayHash:race.digest, params:String(params)});
  console.log(engine, id, meta.width, meta.height, meta.ratio, meta.gpu);
  if (action !== "auto" && (meta.width !== width || meta.height !== height || meta.ratio !== 1)) throw new Error("Wrong render size");
  if (action !== "stills" && (!Number.isFinite(meta.readyMs) || !meta.loadedBytes)) throw new Error("Missing launch timings");
  if (engine === "unity" && meta.config.preset !== (process.env.UNITY_QUALITY || "balanced")) throw Error("Wrong preset");
  // Rewind with all the assets resident.
  await page.evaluate(r => window.__tomtom.replay(r.events, r.options), replay);
  let frames;
  if (action !== "stills") {
    if (action === "gpu") await page.evaluate(() => { window.__measureGpu = true; });
    const host = [sample()];
    const take = setInterval(()=>host.push(sample()),2000);
    take.unref();
    frames = await page.evaluate(({ first, last }) => new Promise((resolve, reject) => {
      const g = window.__tomtom, samples = [];
      const until = performance.now() + last * 1000 / 60 * 3;
      let previous = -1;
      const sample = time => {
        const s = g.state(), frame = g.frames();
        if (performance.now() > until) { reject(Error("Player stalled at " + s.tick)); return; }
        if (s.tick >= first && frame !== previous) {
          const {x, z, heading, leg, phase} = s.boat, draw = g.unity && g.renderInfo();
          const rivals = [];
          for (const b of s.rivals) rivals.push(b.x,b.z,b.heading);
          samples.push({ time, frame, tick:s.tick, x, z, heading, leg, phase, camera:g.cameraHeading(), drawn:g.drawn(),
            boats:s.rivals.length + 1, rivals, renderTick:draw?.tick, renderCount:draw?.boats,
            scale:g.pixelRatio() });
          previous = frame;
        }
        if (s.tick >= last) resolve(samples);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }), { first:startTick, last:endTick });
    clearInterval(take);
    meta.activity = host.slice(1).map((end,i)=>utilisation(host[i],end));
    meta.stats = checkRun(meta, frames);
    if (action === "gpu") {
      await page.waitForFunction(() => !window.__readTimer().pending, null, {polling:100,timeout:15000});
      const queries = await page.evaluate(() => window.__readTimer());
      if (!queries.supported || queries.invalid || queries.results.length < frames.length*.97)
        throw Error("GPU timer unavailable or disjoint: " + queries.results.length + "/" + frames.length);
      const byFrame = new Map(queries.results.map(q => [q.frame,q.ms]));
      for (const f of frames) f.gpuMs = byFrame.get(f.frame);
      const { frames:count, meanMs,p50,p95,p99 } = frameStats(frames.filter(f=>f.gpuMs).map(f=>f.gpuMs));
      if (count < frames.length*.97) throw Error("Missing GPU measurements");
      meta.gpuTime = {count,meanMs,p50,p95,p99};
      console.log("GPU milliseconds",meta.gpuTime);
    }
  } else {
    frames = [];
    for (const tick of shots) {
      await page.evaluate(t => window.__nextShot(t), tick);
      await page.waitForFunction(t => window.__tomtom.state().tick >= t, tick, { polling:50, timeout:90000 });
      const frame = await page.evaluate(() => {
        const g = window.__tomtom, s = g.state(), {x, z, heading, leg, phase} = s.boat;
        return { tick:s.tick, frame:g.frames(), x, z, heading, leg, phase, boats:s.rivals.length + 1,
          rivals:s.rivals.flatMap(b => [b.x,b.z,b.heading]),
          camera:g.cameraHeading(), drawn:g.drawn(), info:g.renderInfo(), ratio:g.pixelRatio() };
      });
      if (frame.tick !== tick || frame.ratio !== 1) throw new Error("Missed capture: " + JSON.stringify(frame));
      frames.push(frame);
      if (tick === shots[0]) await page.screenshot({ path:resolve(result, "hud.png") });
      await page.evaluate(() => document.querySelector("#scene").style.setProperty("z-index","99999","important"));
      await page.screenshot({ path:resolve(result, tick + ".png") });
      if (shots.length < 20) console.log(tick, frame.camera, frame.info);
    }
  }
  checkTrack(frames, race.track);
  meta.endLoad = loadavg();
  if (errors.length) throw new Error(errors.join("\n"));
  writeFileSync(resolve(result,"run.json"), JSON.stringify({meta, frames}) + "\n");
  console.log(result, meta.stats ?? "photographs saved");
} finally {
  await browser?.close();
  await server.close();
}
