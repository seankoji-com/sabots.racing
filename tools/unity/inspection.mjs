#!/usr/bin/env node
// Visual and control regression checks, deliberately separate from all timing.
// This test moves the camera to inspect the sixth buoy without editing a race.
import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(".artifacts/unity-port");
const out = resolve(root,"inspection");
mkdirSync(out,{recursive:true});
const browser = await chromium.launch({ channel:"chrome", args:process.platform === "darwin"
  ? ["--use-angle=metal","--enable-gpu"] : ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const errors = [], record = {};
try {
  const page = await browser.newPage({ viewport:{width:1280,height:720} });
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{
    if (m.type()==="error" || /exception:|shader error|failed to compile/i.test(m.text()))
      errors.push(m.text().slice(0,350));
  });
  await page.context().setOffline(true);
  page.setDefaultTimeout(60000);
  await page.addInitScript(()=>{
    const gl = WebGL2RenderingContext.prototype;
    window.calls = 0;
    window.instanced = 0;
    window.instances = 0;
    for (const name of ["drawElements","drawArrays","drawArraysInstanced","drawElementsInstanced","drawRangeElements"]) {
      const draw = gl[name];
      gl[name] = function(...args) {
        if (this.canvas.id === "scene") {
          window.calls++;
          if (name.endsWith("Instanced") && args.at(-1)>1) {
            window.instanced++;
            window.instances+=args.at(-1);
          }
        }
        return draw.apply(this,args);
      };
    }
  });
  const game = pathToFileURL(resolve(root,"Tom Tom.html")).href;
  async function open(params) {
    await page.goto(game+"?touch=0&telemetry=0&"+params);
    await page.waitForFunction(()=>window.__tomtom?.frames()>5,null,{timeout:180000});
    await page.evaluate(()=>{
      const send = window.tomTomUpdate;
      window.tomTomUpdate = f=>{
        const result = send(f);
        if (!result) return result;
        if (window.eye) f.set(window.eye,4);
        window.packet = f.slice();
        return result;
      };
    });
  }
  const capture = key=>page.screenshot({path:resolve(out,key+".png")});
  async function inspectMark({x,z,type}, distance=6) {
    const frame = await page.evaluate(([x,z,d,type])=>{
      const h = .5+.18*d, pitch = .5*Math.atan2(h-(type > 0 ? .62 : .15),d);
      window.eye=[x,h,z-d,Math.sin(pitch),0,0,Math.cos(pitch),38];
      document.querySelector("#scene").style.setProperty("z-index","99999","important");
      return window.__tomtom.frames();
    },[x,z,distance,type]);
    await page.waitForFunction(n=>window.__tomtom.frames()>n+4,frame);
    await capture("mark-"+type);
  }
  async function measure(key) {
    record[key] = await page.evaluate(async()=>{
      const next = ()=>new Promise(requestAnimationFrame);
      for (let i=0;i<4;i++) await next();
      const first = window.calls, before = window.__tomtom.frames(), batches=window.instanced, objects=window.instances;
      for (let i=0;i<12;i++) await next();
      return {callbacks:12, gameFrames:window.__tomtom.frames()-before, calls:window.calls-first,
        batches:window.instanced-batches, instances:window.instances-objects};
    });
    console.log(key,record[key]);
  }
  await open("fixedDpr=1&time=morning");
  await capture("morning");
  await page.click("#sail");
  await page.click("#river");
  await page.selectOption("#assist","expert");
  await page.click("#brief-start");
  await page.waitForFunction(()=>window.packet?.[14]===21 && window.packet[30]>45);
  await measure("sailing");
  expect(record.sailing.calls).toBeGreaterThan(500);
  record.course = await page.evaluate(()=>{
    const f = window.packet, pins = 64 + 22*26;
    const marks = Array.from({length:f[15]},(_,i)=>({x:f[pins+4*i], z:f[pins+4*i+2], type:f[pins+4*i+3]}));
    const gust = pins+16*4+8+3+1+120*6;
    const field = f.slice(gust+2,gust+2+64*64);
    return {marks,level:window.__tomtom.state().assistance, strength:f[gust], tile:f[gust+1],
      min:Math.min(...field),max:Math.max(...field)};
  });
  const {course} = record;
  expect(course.level).toBe("expert");
  expect(course.strength).toBeCloseTo(.3,4);
  expect(course.tile).toBe(170);
  expect(course.min).toBeLessThan(-.1);
  expect(course.max).toBeGreaterThan(.1);
  expect(course.marks.map(m=>m.type)).toEqual([0,0,1,2,3,4,5,6]);
  await capture("gusts");
  for (const mark of course.marks.slice(-2)) await inspectMark(mark);
  await page.evaluate(()=>{ window.eye=null; document.querySelector("#scene").style.removeProperty("z-index"); });
  await measure("restored");
  await page.click("#pause");
  await expect(page.locator("#options")).toBeVisible();
  await measure("paused");
  await capture("pause");
  await page.click("#resume");
  await measure("resumed");
  expect(record.resumed.gameFrames).toBeGreaterThan(0);
  record.presets = [];
  for (const [preset,samples] of [["reference",4],["fast",0],["balanced",4]]) {
    await page.click("#pause");
    const before = await page.evaluate(()=>window.__tomtom.frames());
    await page.click("#quality-toggle");
    await page.click("#resume");
    await page.waitForFunction(n=>window.__tomtom.frames()>n+5,before);
    const info = await page.evaluate(()=>window.__tomtom.unity());
    expect([info.preset,info.samples,info.boats]).toEqual([preset,samples,21]);
    record.presets.push(info);
    await capture("graphics-"+preset);
  }
  await page.click("#pause"); await page.click("#home");
  await page.click("#couch-open");
  await expect(page.locator("#couch-title")).toBeVisible();
  await measure("twoPlayers");
  await capture("two-players");
  for (const k of ["paused","twoPlayers"]) {
    expect(record[k].gameFrames).toBe(0);
    // Some drivers resolve the old framebuffer with one full-screen draw.
    expect(record[k].calls).toBeLessThanOrEqual(record[k].callbacks);
  }
  await open("fixedDpr=1");
  await page.click("#free-open");
  await capture("free-menu");
  await page.click('#outing button[data-wind="9"]');
  await page.waitForFunction(()=>window.__tomtom.state().freeSail && window.packet?.[30]>10);
  record.free = await page.evaluate(()=>{
    const f = window.packet, pins = 64 + 22*26;
    const marks = Array.from({length:f[15]},(_,i)=>({x:f[pins+4*i], z:f[pins+4*i+2], type:f[pins+4*i+3]}));
    const {buoys} = window.__tomtom.state();
    return {marks, collisions:buoys.map(({x,z})=>[x,z])};
  });
  expect(record.free.marks.map(m=>m.type)).toEqual([0,0,1,2,3,4,-6,-6,-7,-7,-7,-7,-11]);
  expect(record.free.collisions).toHaveLength(6);
  for (const [i,[x,z]] of record.free.collisions.entries()) {
    expect(record.free.marks[i].x).toBeCloseTo(x,4);
    expect(record.free.marks[i].z).toBeCloseTo(z,4);
  }
  await inspectMark(record.free.marks[5]);
  await inspectMark(record.free.marks[6],3);
  await inspectMark(record.free.marks.at(-1),3);
  await page.setViewportSize({width:2560,height:1440});
  await open("time=evening");
  await capture("evening");
  await page.click("#sail"); await page.click("#sprint"); await page.click("#brief-start");
  await page.waitForFunction(()=>window.__tomtom.state().tick>15);
  record.default1440 = await page.evaluate(()=>window.__tomtom.unity());
  expect([record.default1440.width,record.default1440.height]).toEqual([1920,1080]);
  expect(errors).toEqual([]);
  writeFileSync(resolve(out,"passed.json"),JSON.stringify(record,null,2));
  console.log("Passed marks, wind, pause, two players, resume and default drawing size");
} finally {
  if (errors.length) console.log("Player errors",errors.slice(0,5));
  await browser.close();
}
