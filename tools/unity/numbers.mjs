#!/usr/bin/env node
// Count distinct roster numbers Tesseract reads in the entire, unaltered frame.
// A match here is a machine legibility check. A boat may be off screen, hidden
// or edge-on, so a missed number does not establish unreadable lettering.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { scenario } from "./scenario.mjs";
import { schedule } from "./suite.mjs";

const root = resolve(process.env.RESULTS_DIR || ".artifacts/unity-port/results");
const prefix = process.argv[2], rows = [], totals = {};
const args = ["stdout","-l","eng","--psm","11","-c","tessedit_char_whitelist=0123456789","tsv"];
const run = argv => execFileSync("tesseract",argv,{
  encoding:"utf8",env:{...process.env,OMP_THREAD_LIMIT:"1"},stdio:["ignore","pipe","pipe"],timeout:90000});
const version = run(["--version"]).split("\n")[0];
const rosters = {sprint:(await scenario("sprint")).numbers,fleet:(await scenario("fleet")).numbers};
for (const task of schedule(prefix,"stills")) {
  const folder = resolve(root,task.result);
  const {meta,frames} = JSON.parse(readFileSync(resolve(folder,"run.json")));
  const numbers = rosters[task.id];
  const player = task.preset === "reference" ? "full" : task.engine;
  assert.equal(numbers.length,meta.expected);
  assert.ok(numbers.every(n=>/^\d+$/.test(n)));
  assert.deepEqual(frames.map(f=>f.tick),task.shots);
  for (const tick of task.shots) {
    const text = run([resolve(folder,tick+".png"),...args]);
    const boxes = text.split("\n").slice(1).map(s=>s.split("\t")).filter(f=>f[0]==="5" && /^\d{4}$/.test(f[11]))
      .map(f=>({number:f[11],score:+f[10],bounds:f.slice(6,10).map(Number)}));
    const hits = Array.from(new Set(boxes.map(b=>b.number).filter(n=>numbers.includes(n))));
    rows.push({player,course:task.id,size:task.size,tick,boxes,hits});
    const key = player+"-"+task.size;
    const stats = totals[key] ??= {frames:0,matched:0,own:0,any:0};
    stats.frames++;
    stats.matched += hits.length;
    stats.own += Number(hits.includes(numbers[0]));
    stats.any += Number(hits.length>0);
  }
}
writeFileSync(resolve(root,prefix+"-numbers.json"),JSON.stringify({version,args,rosters,totals,rows},null,2));
console.log(version,rosters,totals);
