#!/usr/bin/env node
// Exercise real controls and render both complete recorded races in the release Web player.
import { chromium, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { preview } from "vite";

const root = resolve(".artifacts/unity-port");
const outDir = resolve(root,"player");
const offline = process.argv.includes("--offline");
const shots = resolve(root,offline ? "offline-test" : "playtest");
mkdirSync(shots, { recursive: true });
const server = offline ? null : await preview({ configFile:false, build: { outDir },
  preview: { host:"127.0.0.1",port:0 }, logLevel:"error" });
let browser;
const errors = [];
const checks = {};
try {
  browser = await chromium.launch({ channel:"chrome", args: process.platform === "darwin"
    ? ["--use-angle=metal","--enable-gpu"] : ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport:{ width:1280,height:720 }, deviceScaleFactor:1, hasTouch:true });
  if (offline) {
    await page.context().setOffline(true);
    page.on("request", r => {
      if (r.url().startsWith("http")) errors.push("Network request from standalone: " + r.url());
    });
  }
  page.setDefaultTimeout(16000);
  page.on("pageerror", e => { console.error(e.message); errors.push(e.message); });
  page.on("console", m => {
    if (m.type() === "error" || /exception:|shader error|InternalError|failed to compile/i.test(m.text())) {
      errors.push(m.text().slice(0,400)); console.error(errors.at(-1));
    }
  });
  page.on("response", response => {
    if (response.status() >= 400) errors.push(response.status() + " " + response.url());
  });
  const capture = id => page.screenshot({ path: resolve(shots, id+".png") });
  const control = selector => page.locator(selector);
  const click = selector => control(selector).click();
  const open = async (extra = "", touch = false) => {
    const url = server ? server.resolvedUrls.local[0] : pathToFileURL(resolve(root,"Tom Tom.html")).href;
    await page.goto(url + "?fixedDpr=1&touch="+Number(touch)+"&telemetry=0" + extra);
    await page.waitForFunction(() => window.__tomtom?.unity && window.__tomtom.frames() > 4, null, { timeout:90000 });
    await expect(control("#dock")).toBeVisible();
  };
  await open();
  const game = () => page.evaluate(() => {
    const g = window.__tomtom, s = g.state();
    return { tick:s.tick, heading:s.boat.heading, steer:s.boat.steer, sheet:s.boat.sheet,
      course:s.boat.course.id, wind:s.wind.speed, mode:s.mode,
      finished:s.boat.finished, fleet:s.rivals.length+1, draw:g.renderInfo(), free:!!s.freeSail, version:g.unity().version };
  });
  await capture("dock");
  const notices = await page.evaluate(async()=>{
    const href = document.querySelector("#credits-link").href;
    const page = new DOMParser().parseFromString(await (await fetch(href)).text(),"text/html");
    const link = page.querySelector('[download="three-license.txt"], [href="three-license.txt"]');
    const target = link?.getAttribute("href");
    return {
      unity:page.body.textContent.includes("Unity renders Lane Cove"),
      three:!!target && (await (await fetch(new URL(target,href))).text()).includes("Permission is hereby granted"),
    };
  });
  expect(notices).toEqual({unity:true,three:true});
  checks.credits = notices;
  await click("#choose-boat");
  const original = await control("#fleet-count").textContent();
  await click("#fleet-next");
  await expect(control("#fleet-count")).not.toHaveText(original);
  await click("#fleet-back");
  await click("#sail");
  await click("#sprint");
  await control("#assist").selectOption("fun");
  await click("#brief-start");
  await page.waitForFunction(() => window.__tomtom.state().tick > 15);
  const start = await game();
  expect(start.draw.boats).toBe(4);
  await page.keyboard.down("ArrowLeft");
  await page.waitForFunction(first => window.__tomtom.state().tick > first+50, start.tick);
  await page.keyboard.up("ArrowLeft");
  const steered = await game();
  expect(Math.abs(steered.heading-start.heading)).toBeGreaterThan(2);
  expect(steered.draw.width).toBe(1280);
  expect(steered.draw.height).toBe(720);
  await page.waitForFunction(()=>{
    const audio = window.__tomtom.audio();
    return audio.state==="running" && audio.levels.wind>0;
  });
  checks.audio = await page.evaluate(()=>{
    const {state,levels} = window.__tomtom.audio();
    return {state,wind:levels.wind,wash:levels.wash};
  });
  for (const muted of ["true","false"]) {
    await page.keyboard.press("m");
    await expect(control("#speaker")).toHaveAttribute("aria-pressed",muted);
  }
  await capture("sailing");
  await click("#pause");
  await expect(control("#options")).toBeVisible();
  const paused = await game();
  await click("#quality-toggle");
  await expect(control("#quality-toggle")).toHaveText("Graphics: Full reflections");
  await click("#quality-toggle"); await click("#quality-toggle");
  expect((await game()).tick).toBe(paused.tick);
  await click("#resume");
  await page.waitForFunction(t => window.__tomtom.state().tick > t+10, paused.tick);
  await page.keyboard.press("r");
  await expect.poll(async () => (await game()).tick).toBeLessThan(paused.tick);
  await click("#pause"); await click("#home");
  await click("#sail"); await click("#river"); await click("#brief-start");
  await page.waitForFunction(() => window.__tomtom.renderInfo().boats === 21);
  const full = await game();
  expect(full.fleet).toBe(21);
  await capture("full-river");
  await click("#pause"); await click("#home");
  await click("#free-open");
  await control("#outing button[data-wind]").first().click();
  await page.waitForFunction(() => window.__tomtom.state().freeSail && window.__tomtom.state().tick > 5);
  expect((await game()).draw.boats).toBe(1);
  await capture("free");
  await click("#pause"); await click("#home");
  await click("#ladder-open"); await expect(control("#river-dialog")).toBeVisible();
  await click("[data-course=points]");
  await page.getByRole("button", {name:"Set sail"}).click();
  await expect(control("#race-stage")).toHaveText("Points of sail");
  await page.waitForFunction(() => window.__tomtom.state().tick > 8);
  await capture("balls");
  await click("#pause"); await click("#home");
  await click("#first");
  await expect(control("#message")).toContainText("starboard");
  await page.keyboard.down("ArrowRight");
  await expect(control("#message")).toContainText("centre", {timeout:20000});
  await page.keyboard.up("ArrowRight");
  await page.keyboard.press("c");
  await expect(control("#message")).toContainText("ease");
  await page.keyboard.down("ArrowDown");
  await expect(control("#river-dialog")).toContainText("You’re sailing!",{timeout:30000});
  await page.keyboard.up("ArrowDown");
  await capture("first-sail");
  await control("#river-dialog").getByRole("button", { name:"Race now" }).click();
  await click("#brief-start");
  await page.waitForFunction(() => window.__tomtom.state().tick > 5);
  await click("#pause"); await click("#home");
  await page.setViewportSize({ width:390, height:844 });
  await open("",true);
  await expect(control("body")).toHaveClass(/\btouch\b/);
  await page.waitForFunction(() => {
    const screen = document.querySelector("#scene"), player = window.__tomtom.renderInfo();
    return player.width === 390 && Math.abs(player.height - screen.clientHeight) <= 1;
  });
  await capture("phone-dock");
  await control("#sail").tap(); await control("#sprint").tap();
  await control("#assist").selectOption("club");
  await control("#brief-start").tap();
  await page.waitForFunction(() => window.__tomtom.renderInfo().width === 390 &&
    window.__tomtom.renderInfo().height === 844 && window.__tomtom.state().tick > 10);
  const session = await page.context().newCDPSession(page);
  async function drag(selector,dx,dy) {
    await expect(control(selector)).toBeVisible();
    const rect = await control(selector).boundingBox();
    const x = rect.x+rect.width/2, y = rect.y+rect.height/2;
    const finger = (type,touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
    const before = await game();
    await finger("touchStart",[{x,y,id:1}]);
    try {
      await finger("touchMove",[{x:x+dx,y:y+dy,id:1}]);
      await page.waitForFunction(t=>window.__tomtom.state().tick>=t+55,before.tick);
      const held = await game();
      if (selector==="#tiller") await capture("phone-steering");
      return {before,held};
    } finally { await finger("touchEnd",[]); }
  }
  const tiller = await drag("#tiller",-80,0);
  expect(tiller.held.steer).toBeGreaterThan(.15);
  expect(Math.abs(tiller.held.heading-tiller.before.heading)).toBeGreaterThan(2);
  await page.waitForFunction(()=>Math.abs(window.__tomtom.state().boat.steer)<.02);
  const sheet = await drag("#rope",0,(await game()).sheet>.5 ? 90 : -90);
  expect(Math.abs(sheet.held.sheet-sheet.before.sheet)).toBeGreaterThan(.08);
  await session.detach();
  await capture("phone-race");
  checks.controls = { start, steered, full, mobile:await game(), tiller, sheet };
  console.log("Passed dock, selection, helm, pause, resume, retry, Full river, free sail, ladder, First sail and touch controls");
  await page.setViewportSize({ width:1024, height:640 });
  const races = process.argv.includes("--quick") ? [] : [["learn",337.800981],["club",384.479330]];
  for (const [id, time] of races) {
    await open("&timeScale=8");
    const events = JSON.parse(readFileSync("tests/fixtures/" + id + "-script.json","utf8"));
    await page.evaluate(({events,id}) => window.__tomtom.replay(events, {startMode:id}),{events,id});
    await page.waitForFunction(() => window.__tomtom.state().mode === "finished",null,{timeout:200000});
    await expect(control("#result")).toBeVisible();
    const result = await page.evaluate(() => {
      const g = window.__tomtom, s = g.state();
      return { frames:g.frames(), drawn:g.renderInfo(), finish:s.boat.finishTime,
        finishEvents:s.log.filter(e => e.text === "Finished!").length, standings:s.series?.results[0],
        place:document.querySelector("#result").dataset.place };
    });
    console.log(id,result);
    expect(result.finish).toBeCloseTo(time,5);
    expect(result.finishEvents).toBe(1);
    if (id === "learn") expect(result.place).toBe("1");
    if (id === "club") {
      expect(result.standings).toHaveLength(6);
      expect(result.standings.every(v => v !== null)).toBeTruthy();
    }
    checks[id] = result;
    await capture(id + "-finished");
    await click("#watch");
    await expect(control("#review")).toBeVisible();
    await click("#practise");
    await expect(control("#review")).not.toBeVisible();
    await page.waitForFunction(() => window.__tomtom.state().mode === "sailing");
  }
  expect(errors).toEqual([]);
  writeFileSync(resolve(shots,"passed.json"), JSON.stringify(checks,null,2));
} catch (e) {
  const page = browser?.contexts()[0]?.pages()[0];
  await page?.screenshot({path:resolve(shots,"failure.png")}).catch(()=>{});
  throw e;
} finally { await browser?.close(); await server?.close(); }
