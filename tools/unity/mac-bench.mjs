#!/usr/bin/env node
// Separate diagnostic for the signed, windowed Mac player. Keep it out of the
// Web comparisons. The camera callback and browser frame clock differ.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveRace, loadRace, scenario } from "./scenario.mjs";
import { quiet, sample, settle, utilisation } from "./host.mjs";
import { frameStats, median } from "./metrics.mjs";

export function inputs(race) {
  const data = Buffer.alloc(2116);
  data[0] = race.id === "sprint" ? 1 : 2;
  let index=0, mask=0;
  for (let tick=0;tick<data.length-1;tick++) {
    while (race.events[index]?.tick === tick) {
      const event = race.events[index++];
      const bit = {ArrowLeft:1,ArrowRight:2}[event.key];
      assert.ok(bit && ["up","down"].includes(event.type));
      mask = event.type === "down" ? mask|bit : mask&~bit;
    }
    data[tick+1] = mask;
  }
  return data;
}

const wrap = d => ((d+540)%360)-180;
export function readTiming(buffer,race,width,height) {
  const header = Array.from({length:6},(_,i)=>buffer.readInt32LE(i*4));
  const count = header[3];
  assert.deepEqual(header,[width,height,race.expected,count,1,4],"Mac resolution, boats, VSync or MSAA changed");
  assert.ok(count>1 && count<=9000);
  assert.equal(buffer.length,24+count*(12+12*race.expected));
  const gaps = [];
  let pos = 24, last, first, previous = 0;
  for (let i=0;i<count;i++) {
    const time = buffer.readDoubleLE(pos), tick = buffer.readInt32LE(pos+8);
    pos += 12;
    if (i) gaps.push(time-last);
    else first = tick;
    assert.ok(tick>=300 && tick<=2114 && tick>=previous && tick-previous <= (i ? 15 : 314));
    last = time;
    previous = tick;
    const a = race.track[tick-2], b = race.track[tick-1];
    // Every drawn point must lie on the same one-tick segment as in the Web
    // race, allowing for Unity's single precision and compass wraparound.
    for(let j=0;j<race.expected;j++) {
      const start = j ? 3+j*3 : 0;
      for(let k=0;k<3;k++) {
        const idx = start+k, value = buffer.readFloatLE(pos);
        pos+=4;
        const delta = v => k===2 ? wrap(v-a[idx]) : v-a[idx];
        const p = delta(value), q = delta(b[idx]);
        assert.ok(p>=Math.min(0,q)-.0001 && p<=Math.max(0,q)+.0001,
          "Different Mac pose at tick "+tick+", boat "+j+", component "+k);
      }
    }
  }
  assert.ok(previous>=2100);
  const stats = frameStats(gaps);
  assert.ok(Math.abs(stats.seconds-(previous-first)/60)<.25,"Native simulation clock drift");
  return stats;
}

const dir = resolve(".artifacts/unity-port"), root = resolve(dir,"results");
const app = resolve(dir,"sabots.racing.app");
const hash = bytes=>createHash("sha256").update(bytes).digest("hex");
const load = path=>JSON.parse(readFileSync(path,"utf8"));
const save = (path,item)=>writeFileSync(path,JSON.stringify(item,null,2)+"\n",{flag:"wx"});
async function measure(folder,race,width,height,profile,build) {
  const gate = profile ? await settle() : [];
  mkdirSync(folder);
  writeFileSync(resolve(folder,"helm.bin"),inputs(race));
  const log = resolve(folder,"player.log");
  const child = spawn(resolve(app,"Contents/MacOS/sabots.racing"),[
    "-screen-fullscreen","0","-screen-width",String(width),"-screen-height",String(height),
    "-force-metal","-tomtom-measure",folder,"-logFile",log,
  ],{cwd:folder,stdio:"ignore"});
  const date = new Date().toISOString();
  save(resolve(folder,"process.json"),{pid:child.pid,date});
  console.log(date,race.id,width,height,"PID",child.pid);
  const host = [sample()];
  const measureHost = setInterval(()=>host.push(sample()),2000);
  const timeout = setTimeout(()=>child.kill("SIGTERM"),150000);
  try {
    const [code] = await once(child,"exit");
    assert.equal(code,0,"Mac player stopped before completing the trial");
  } finally { clearTimeout(timeout); clearInterval(measureHost); }
  const lines = readFileSync(log,"utf8").split("\n");
  const device = lines.find(s=>s.startsWith("sabots.racing measured Metal on Apple"));
  assert.ok(device && !lines.some(s=>/Exception:|Shader error|failed to compile/i.test(s)),"Mac player error");
  const stats = readTiming(readFileSync(resolve(folder,"pacing.bin")),race,width,height);
  const activity = host.slice(1).map((s,i)=>utilisation(host[i],s));
  save(resolve(folder,"run.json"),{date,device,build,profile,gate,activity,stats,
    id:race.id,width,height,digest:race.digest});
  if (profile) console.log(stats);
  else console.log("Verified the rendered fleet throughout the 30-second Mac race segment.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [label,mode="measure",size="1280x720"] = process.argv.slice(2);
  assert.match(label || "",/^[a-z0-9_]+$/i);
  assert.ok(["check","measure","resume","analyse"].includes(mode));
  assert.ok(["1280x720","2560x1440"].includes(size));
  const [width,height] = size.split("x").map(Number);
  const profile = mode!=="check", results = [], races = {};
  if (mode!=="analyse") execFileSync("codesign",["--verify","--deep","--strict",app]);
  const build = mode==="analyse" ? null : hash(Buffer.concat([
    readFileSync(resolve(app,"Contents/MacOS/sabots.racing")),
    readFileSync(resolve(app,"Contents/_CodeSignature/CodeResources")),
  ]));
  mkdirSync(root,{recursive:true});
  for (let pair=1;pair<=(profile ? 4 : 1);pair++) {
    for (const id of (pair%2 ? ["sprint","fleet"] : ["fleet","sprint"])) {
      const name = label+"_mac"+pair+"-"+id+"-"+size;
      const folder = resolve(root,name), path = resolve(folder,"run.json");
      if (mode!=="analyse" && !(mode==="resume" && existsSync(path))) {
        races[id] ??= await scenario(id);
        archiveRace(root,races[id]);
        await measure(folder,races[id],width,height,profile,build);
      }
      const row = load(path);
      races[id] ??= loadRace(root,row.digest);
      assert.deepEqual([row.id,row.width,row.height,row.profile,row.digest],[id,width,height,profile,races[id].digest]);
      if (profile) assert.ok(quiet(row.gate) && row.gate.slice(-2).every(s=>Number.isFinite(s.gpuPct)) &&
        row.activity.length>=10);
      assert.equal(row.build,build ?? results[0]?.build ?? row.build);
      assert.equal(row.device,results[0]?.device ?? row.device);
      assert.deepEqual(readFileSync(resolve(folder,"helm.bin")),inputs(races[id]));
      assert.deepEqual(row.stats,readTiming(readFileSync(resolve(folder,"pacing.bin")),races[id],width,height));
      results.push({name,...row});
    }
  }
  if (profile) {
    const summary = ["sprint","fleet"].map(id=>{
      const rows = results.filter(r=>r.id===id);
      const keys = ["fps","p50","p95","p99","missedPct"];
      return {id,...Object.fromEntries(keys.map(k=>[k,median(rows.map(r=>r.stats[k]))]))};
    });
    writeFileSync(resolve(root,label+"-mac-"+size+".json"),JSON.stringify({summary,results},null,2)+"\n");
    console.table(summary);
  }
}
