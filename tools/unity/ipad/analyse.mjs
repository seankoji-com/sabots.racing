#!/usr/bin/env node
// Read one run copied from River Check's own container. Refuse to mix the
// short Mac rehearsal, the adaptive run and the matched iPad comparisons.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { identifier, program } from "./plan.mjs";
import { frameStats, median } from "../metrics.mjs";
import { pairing } from "../compare.mjs";
import { loadRace } from "../scenario.mjs";

const load=path=>JSON.parse(readFileSync(path,"utf8"));
const thermal=["nominal","fair","serious","critical"];
const normal=x=>((x+540)%360)-180;

export function validate(data,stage,info,race) {
  assert.deepEqual(data.stage,stage,"Unexpected order, duration or preset");
  const {system,player:p}=data;
  assert.ok(system.length>=2,"Missing battery and temperature samples");
  for(const s of system) {
    assert.ok(thermal.includes(s.thermal) && Number.isFinite(s.uptime+s.time));
    if(info.platform==="iPadOS") {
      assert.ok(s.batteryLevel>=0 && s.batteryLevel<=1 && typeof s.lowPower==="boolean");
      assert.ok(["charging","unplugged","full"].includes(s.batteryState));
      // WebKit halves its frame rate in this mode, so the pair would be unfair.
      assert.equal(s.lowPower,false,"Low Power Mode was on");
    }
  }
  assert.ok(system.at(-1).uptime>system[0].uptime,"Non-monotonic system clock");
  assert.equal(p.stage,stage.number);
  assert.equal(p.engine,stage.engine);
  assert.equal(p.quality,stage.quality);
  assert.equal(p.digest,race.digest);
  assert.equal(p.width,info.width);
  assert.equal(p.height,info.height);
  if(p.engine==="three")assert.equal(p.shore,true);
  assert.equal(p.clock,p.engine==="three"?"requestAnimationFrame":"Unity camera");
  const stepMs=p.rules?.stepMs ?? null;
  assert.ok(stepMs===null || (Number.isFinite(stepMs) && stepMs>0),"Invalid rules time");
  const rows=p.frames;
  assert.ok(rows.length>=2);
  const gaps=[],pixels=[];
  const first=rows[0][1],last=rows.at(-1)[1];
  assert.ok(first>=stage.first && first<=stage.first+15 && last>=stage.end && last<=stage.end+15);
  for(let i=0;i<rows.length;i++){
    const row=rows[i],prev=rows[i-1];
    assert.ok(row.length===18 && row.every(Number.isFinite),"Incomplete race record");
    const [t,tick,frame,w,h,samples]=row;
    assert.ok(Number.isSafeInteger(tick)&&Number.isSafeInteger(frame));
    assert.ok(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0);
    if(!stage.adaptive) {
      assert.equal(w,info.width);assert.equal(h,info.height);
      assert.equal(samples,stage.quality==="high"?4:0);
    } else {
      assert.ok([0,2,4].includes(samples) && w<=2*info.width && h<=2*info.height);
    }
    pixels.push(w*h);
    if(i) {
      assert.equal(frame,prev[2]+1,"Missed draw callback");
      assert.ok(tick>=prev[1] && tick-prev[1]<=15);
      gaps.push(t-prev[0]);
    }
    const a=race.track[tick-2],b=race.track[tick-1];
    assert.ok(a?.[5]===4 && b?.[5]===4,"Wrong race");
    for(let j=0;j<4;j++) {
      const k=j?3+j*3:0;
      for(let axis=0;axis<3;axis++){
        const delta=v=>axis===2?normal(v-a[k+axis]):v-a[k+axis];
        const x=delta(row[6+3*j+axis]), end=delta(b[k+axis]);
        const agrees=p.engine==="three"?Math.abs(x-end)<=.0001:
          x>=Math.min(0,end)-.0001 && x<=Math.max(0,end)+.0001;
        assert.ok(agrees,`${p.engine} tick ${tick}, boat ${j+1} departed from the common track`);
      }
    }
  }
  const stats=frameStats(gaps);
  assert.ok(Math.abs(stats.seconds-(last-first)/60)<.25,"Race and wall clocks drifted");
  const states=system.map(s=>s.thermal);
  return {number:stage.number,engine:stage.engine,quality:stage.quality,pair:stage.pair,adaptive:stage.adaptive,
    ...stats,minPixels:Math.min(...pixels),medianPixels:median(pixels),maxPixels:Math.max(...pixels),
    maxThermal:thermal[Math.max(...states.map(s=>thermal.indexOf(s)))],
    hot:states.some(s=>s==="serious"||s==="critical"),attempt:data.attempt ?? 1,
    stepMs,rulesFrameMs:p.rules?.frameMs ?? null,secure:p.secure ?? null,notes:p.notes ?? [],startBattery:system[0].batteryLevel,endBattery:system.at(-1).batteryLevel};
}

// Four complete pairs use the published rule. With fewer, report the numbers
// and never a winner.
export function score(three,unity,wanted=4) {
  const pairs=three.filter(a=>unity.some(b=>b.pair===a.pair)).map(a=>[a,unity.find(b=>b.pair===a.pair)]);
  const hot=pairs.filter(p=>p.some(t=>t.hot)).length;
  if(pairs.length===wanted) return {pairs:wanted,hot,...pairing(pairs.map(p=>p[0]),pairs.map(p=>p[1]))};
  const changes=pairs.map(([a,b])=>100*(b.fps-a.fps)/a.fps);
  const middle=side=>pairs.length ? {fps:median(pairs.map(p=>p[side].fps)),p95:median(pairs.map(p=>p[side].p95))} : null;
  return {pairs:pairs.length,hot,baseline:middle(0),candidate:middle(1),changes,
    pairedPct:pairs.length?median(changes):null,verdict:"partial"};
}

export function summarise(dir,archive) {
  const get=name=>load(resolve(dir,name+".json"));
  const plan=get("plan"), info=get("system");
  // A session that stopped early, or was closed, still has complete pairs.
  const ending=["done","failed"].find(name=>existsSync(resolve(dir,name+".json")));
  const done=ending ? get(ending) : {problem:"The app closed without a final record",faults:[],skipped:[],notes:[]};
  const saved=readdirSync(dir).filter(f=>/^trial-\d+\.json$/.test(f)).length;
  assert.ok(saved>0,"No complete trials");
  if(ending) assert.equal(done.completed,saved,"The final record and saved trials disagree");
  if(ending==="done") assert.equal(done.problem,"");
  assert.equal(plan.identifier,identifier);
  const ipad=info.platform==="iPadOS";
  assert.ok(ipad || ["macOS","iPadOS Simulator"].includes(info.platform));
  assert.ok(info.width>info.height && info.height>=300);
  if(ipad) {
    assert.equal(plan.quick,false,"Refusing a short run on iPad");
    assert.equal(info.bundle,identifier,"Unexpected test application");
    assert.deepEqual([info.width,info.height],[info.screenWidth,info.screenHeight],"The app did not fill the screen");
  }
  assert.match(plan.webHash,/^[a-f0-9]{64}$/);
  assert.match(plan.helmHash,/^[a-f0-9]{64}$/);
  const race=loadRace(archive,plan.digest);
  assert.equal(info.digest,plan.digest);
  const {webHash,helmHash,...expected}=plan;
  assert.deepEqual(expected,program(race,plan.quick),"Rehearsal or input changed");
  let end=info.system.uptime;
  const name=stage=>"trial-"+String(stage.number).padStart(2,"0");
  const trials=plan.steps.filter(stage=>existsSync(resolve(dir,name(stage)+".json"))).map(stage=>{
    const data=get(name(stage));
    assert.ok(data.system[0].uptime>=end,"Overlapping runs");
    end=data.system.at(-1).uptime;
    return validate(data,stage,info,race);
  });
  const comparisons=["low","high"].map(quality=>{
    const select=engine=>trials.filter(t=>t.quality===quality && t.engine===engine && !t.adaptive);
    const result=score(select("three"),select("unity"));
    if(!ipad)result.verdict="rehearsal";
    return {quality,...result};
  });
  return {platform:info.platform,rehearsal:!ipad,quick:plan.quick,width:info.width,height:info.height,
    digest:plan.digest,webHash,helmHash,elapsed:end-info.system.uptime,
    complete:saved===17,saved,problem:done.problem,faults:done.faults,skipped:done.skipped,notes:done.notes,
    trials,comparisons,adaptive:trials.find(t=>t.adaptive)};
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const [folder,trackDir]=process.argv.slice(2);
  assert.ok(folder,"Pass a run directory");
  const summary=summarise(resolve(folder),resolve(trackDir || ".artifacts/unity-port/river-check"));
  writeFileSync(resolve(folder,"summary.json"),JSON.stringify(summary,null,2)+"\n");
  console.log(summary.platform,summary.rehearsal?"rehearsal":"measurement",summary.elapsed,"seconds");
  console.log(summary.saved,"of 17 trials saved.",summary.problem || "No session problem.");
  if(summary.faults.length) console.table(summary.faults);
  console.table(summary.comparisons.map(r=>({quality:r.quality,pairs:r.pairs,hotPairs:r.hot,three:r.baseline?.fps,
    unity:r.candidate?.fps,pairedPct:r.pairedPct===null?null:+r.pairedPct.toFixed(2),verdict:r.verdict})));
  // The loop shows the cost of a step alone. The frame figure is what a real frame paid.
  const rules=(engine,key)=>{
    const values=summary.trials.filter(t=>t.engine===engine && t[key]!==null).map(t=>t[key]);
    return values.length ? +median(values).toFixed(4) : "none";
  };
  for(const [label,key] of [["Race rules, ms per step in a loop.","stepMs"],["Race rules, ms per rendered frame.","rulesFrameMs"]])
    console.log(label,"Three.js",rules("three",key),"Unity",rules("unity",key));
  if(summary.adaptive) console.log("Adaptive High (standalone)",summary.adaptive.fps,"FPS");
}
