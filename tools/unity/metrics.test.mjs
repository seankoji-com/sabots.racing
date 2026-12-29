import test from "node:test";
import assert from "node:assert/strict";
import { frameStats, checkRun, median } from "./metrics.mjs";
import { checkTrack, replayDigest } from "./scenario.mjs";
import { schedule, scenarios, stressCases } from "./suite.mjs";
import { pairing, verify } from "./compare.mjs";
import { quiet, utilisation, settle } from "./host.mjs";
import { inputs, readTiming } from "./mac-bench.mjs";
import { headline, spacing, activityCheck } from "./report.mjs";

test("delivered frame intervals include stalls, not the mean of instantaneous rates", () => {
  const stats = frameStats([10,10,10,70]);
  assert.equal(stats.fps,40);
  assert.equal(stats.p50,10);
  assert.equal(stats.p95,70);
  assert.equal(stats.over20,25);
  assert.deepEqual(frameStats([1000/60,1000/30,50]).missed60Hz,3);
  assert.equal(median([10,2,5,1]),3.5);
  for (const invalid of [[],[NaN],[0,10],[-1],[Infinity]]) assert.throws(()=>frameStats(invalid));
});

test("each course and resolution alternates launch order across four matched pairs",()=>{
  for (const phase of ["time","auto","gpu","tune","stress"]) {
    const plan = schedule("m1",phase);
    assert.equal(new Set(plan.map(p=>p.result)).size,plan.length);
    if (phase==="stress") {
      assert.equal(plan.length,16);
      assert.ok(plan.every(t=>t.action==="time"&&t.size==="3840x2160"&&t.seconds===30));
    }
    for (const [course,size] of phase==="stress" ? stressCases : scenarios) {
      if (phase === "gpu" && size !== "1280x720") continue;
      if (phase === "tune" && (course !== "fleet" || size !== "2560x1440")) continue;
      const group = plan.filter(x=>x.id===course && x.size===size).map(x=>x.preset||x.engine);
      assert.equal(group.length,8);
      const [a,b] = group;
      assert.notEqual(a,b);
      assert.deepEqual(group,[a,b,b,a,a,b,b,a]);
    }
  }
  for (const label of ["",".","../bogus","run/1"]) assert.throws(()=>schedule(label,"time"));
  assert.throws(()=>schedule("tag","bad"));
  assert.deepEqual(schedule("s","motion")[0].shots,schedule("s","motion2x")[0].shots);
  assert.equal(schedule("s","motion")[0].shots.length,120);
});

test("decision uses paired gains, direction, minimum wins and a ceiling",()=>{
  const rows = (...x) => x.map(fps=>({fps}));
  const base = rows(50,50,50,50);
  assert.equal(pairing(base,rows(50,56,55,55)).verdict,"faster");
  assert.equal(pairing(base,rows(51,51,51,51)).verdict,"inconclusive");
  assert.equal(pairing(base,rows(49,49,70,70)).verdict,"inconclusive");
  assert.equal(pairing(base,rows(45,49,46,51)).verdict,"slower");
  assert.equal(pairing(rows(60,59.8,60,60),rows(59.8,60,60,60)).verdict,"ceiling");
  assert.throws(()=>pairing(base,rows(58)));
});

function fixture() {
  const task = schedule("test","time")[1];
  const track = Array.from({length:2100},(_,i)=>[i+1,12,35,1,0,4,4,2,6,1,3,4,9,2,3]);
  const race = {events:[],options:{},track};
  race.digest = replayDigest(race);
  const meta = {
    cpu:"Apple M1",quality:"high",gate:[3000,6000].map(time=>({time,duration:3000,idle:.81,load:4,cores:8,gpuPct:5})),
    activity:Array(17).fill({idle:.55}),
    ...task, gpu:"Metal Renderer: M1", expected:4, runtime:"unity", requested:[1280,720],
    width:1280, height:720, dpr:1, ratio:1, startTick:300, endTick:2100, loadedBytes:32, readyMs:301,
    resources:[{body:32,decoded:60}], params:"quality=high&sharp=1&fixedDpr=1&touch=0&telemetry=0&engine=unity&preset=balanced",
    config:{preset:"balanced",samples:4,boats:4,reflections:1},
    buildHash:"a".repeat(64),indexHash:"b".repeat(64),replayHash:race.digest,startLoad:[1],endLoad:[1],
  };
  const frames = Array.from({length:1801},(_,i)=>{
    const tick = i+300;
    return {tick,x:tick,z:12,heading:35,leg:1,phase:0,boats:4,time:1000*tick/60,frame:i+17,scale:1,
      renderTick:tick,renderCount:4,camera:44,rivals:track[tick-1].slice(6),drawn:{x:tick-.5,z:12}};
  });
  meta.stats = checkRun(meta,frames);
  return {task,race,run:{meta,frames}};
}

test("a GPU timeout breaks an idle pair and repeated timeouts fail closed",async()=>{
  let calls=0;
  const fail=()=>{throw Object.assign(Error("GPU timeout"),{code:"ETIMEDOUT"})};
  const values=await settle(async()=>{
    if (++calls===2) return fail();
    return {duration:3000,idle:.92,load:2,cores:8,gpuPct:1};
  });
  assert.equal(calls,4);
  assert.equal(quiet(values.slice(0,3)),false);
  assert.equal(quiet(values),true);
  calls=0;
  await assert.rejects(settle(async()=>{calls++;return fail()}),/GPU timeout/);
  assert.equal(calls,3);
  await assert.rejects(settle(async()=>{throw Error("No GPU data")}),/No GPU data/);
});

test("report counts ceiling results separately and preserves launch gaps",()=>{
  const cases=["ceiling","inconclusive","faster","slower"].map(verdict=>({verdict}));
  assert.match(headline(cases),/Unity was faster in 1 of the four/);
  assert.match(headline(cases),/Three.js was faster in 1 of the four/);
  assert.match(headline(cases),/ceiling in one test/);
  assert.throws(()=>headline(cases.slice(1)));
  assert.throws(()=>headline([...cases.slice(1),{verdict:"exploratory"}]));
  const rows=[0,50,90,590].map((t,i)=>({
    phase:"time",pair:1+Math.floor(i/2),course:"fleet",size:"1280x720",
    slot:i%2?"candidate":"baseline",gateEndedAt:new Date(t*1000).toISOString()
  }));
  assert.deepEqual(spacing(rows),{median:275,max:500});
  assert.throws(()=>spacing(rows.slice(1)));
  assert.throws(()=>spacing([rows[1],rows[0]]));
  assert.throws(()=>spacing([rows[0],rows[3]]));
  assert.throws(()=>spacing([rows[0],{...rows[1],slot:"baseline"}]));
  const samples=rows.map((r,i)=>({...r,saturated:i===0?1:0}));
  const records=[{...samples[0],changes:[40,10],pairedPct:25}];
  assert.deepEqual(activityCheck(samples,records)[0].slice(1),["+25.0%","1 / 2","+10.0%"]);
  assert.throws(()=>activityCheck(samples.slice(1),records));
});

test("reject wrong settings, hardware, workload, corrupted times and stale pictures",()=>{
  const {task,race,run} = fixture();
  assert.equal(verify(run,task,race).fps,60);
  assert.equal(verify(run,task,race).decodedBytes,60);
  for (const patch of [
    {resources:[{body:32,decoded:-1}]}, {resources:[{body:33,decoded:80}]},
    {gpu:"ANGLE SwiftShader"}, {gpu:""}, {width:640}, {height:721}, {ratio:.9}, {dpr:2},
    {expected:3}, {endTick:2099}, {engine:"three"}, {runtime:"three"}, {params:""},
    {config:{...run.meta.config,samples:1}}, {replayHash:"0".repeat(64)}, {gate:[]}, {stats:{fps:80}},
    {gate:undefined}, {quality:"low"}, {activity:[]}, {gate:run.meta.gate.map(s=>({...s,gpuPct:undefined}))},
  ]) assert.throws(()=>verify({...run,meta:{...run.meta,...patch}},task,race));
  for (const patch of [
    {x:0},{rivals:[]},{rivals:[0,...run.frames[500].rivals.slice(1)]},{tick:499},{time:0},{frame:3},
    {camera:NaN},{heading:78},{drawn:{x:801,z:12}},{renderTick:798},{renderCount:1},{phase:2},
    {scale:.9},{scale:undefined},
  ]) {
    const frames = run.frames.slice();
    frames[500] = {...frames[500],...patch};
    assert.throws(()=>verify({...run,frames},task,race));
  }
  assert.throws(()=>checkRun(run.meta,run.frames.slice(30)));
  assert.throws(()=>checkRun(run.meta,run.frames.slice(0,-30)));
  assert.throws(()=>checkRun(run.meta,run.frames.map(f=>({...f,time:f.time*2}))));
  assert.throws(()=>checkTrack([{...run.frames[0],drawn:{x:298,z:12}}],race.track));
});

test("adaptive measurements retain actual scale without relaxing fixed-size checks",()=>{
  const {run:{frames,meta}} = fixture();
  const auto = {...meta,action:"auto",width:640,height:360,ratio:.5};
  const scaled = frames.map(f=>({...f,scale:.5}));
  assert.equal(checkRun(auto,scaled).meanPixelShare,.25);
  assert.throws(()=>checkRun(auto,frames.map(f=>({...f,scale:undefined}))));
  assert.throws(()=>checkRun({...auto,action:"time"},scaled));
  scaled[34].scale = 1.15;
  assert.throws(()=>checkRun(auto,scaled));
});

test("Mac replay stores both arrows on their original ticks and rejects incomplete or different pictures",()=>{
  const race = {id:"sprint",expected:4,events:[
    {tick:1,key:"ArrowLeft",type:"down"}, {tick:3,key:"ArrowRight",type:"down"},
    {tick:4,key:"ArrowLeft",type:"up"}, {tick:5,key:"ArrowRight",type:"up"},
  ],track:Array.from({length:2101},(_,i)=>[i,10,i%2 ? 1 : 359,0,0,4,1,2,3,4,5,6,7,8,9])};
  assert.deepEqual([...inputs(race).subarray(0,8)],[1,0,1,1,3,2,0,0]);
  assert.throws(()=>inputs({...race,events:[{tick:0,key:"w",type:"down"}]}));
  const n = 1801, bytes = Buffer.alloc(24+n*60);
  [1280,720,4,n,1,4].forEach((v,i)=>bytes.writeInt32LE(v,i*4));
  for (let i=0;i<n;i++) {
    const o = 24+i*60;
    bytes.writeDoubleLE(i*1000/60,o); bytes.writeInt32LE(i+300,o+8);
    [i+298.5,10,0,1,2,3,4,5,6,7,8,9].forEach((v,k)=>bytes.writeFloatLE(v,o+12+k*4));
  }
  const check = data=>readTiming(data,race,1280,720);
  assert.equal(check(bytes).fps,60);
  assert.throws(()=>check(bytes.subarray(0,-1)));
  for(const offset of [0,8,16,20,32,36,40,44,80]) {
    const changed = Buffer.from(bytes);
    changed.writeFloatLE(93,offset);
    assert.throws(()=>check(changed));
  }
});

test("a single quiet sample or a high run queue cannot start a trial",()=>{
  const t = {time:0,idle:10,total:50,cores:8,load:2};
  const window = utilisation(t,{...t,time:3000,idle:85,total:150});
  assert.equal(window.idle,.75);
  assert.equal(quiet([window]),false);
  assert.equal(quiet([window,window]),true);
  for (const change of [{load:9},{idle:.69},{duration:5},{gpuPct:21},{gpuPct:-1}])
    assert.equal(quiet([{...window,...change},window]),false);
  assert.throws(()=>utilisation(t,t));
});
