#!/usr/bin/env node
import { strict as assert } from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRun, frameStats, median } from "./metrics.mjs";
import { loadRace, checkTrack } from "./scenario.mjs";
import { schedule, pairs } from "./suite.mjs";
import { quiet } from "./host.mjs";

const fixed = "quality=high&sharp=1&fixedDpr=1&touch=0&telemetry=0";
const sampleKeys = ["fps", "p50", "p95", "p99", "meanMs", "over20", "over33", "longest", "missedPct",
  "minScale", "medianScale", "maxScale", "meanPixelShare", "readyMs", "loadedBytes", "gpuMean", "gpu50", "gpu95"];
const hardware = ["gpu","cpu","platform","release","browser","userAgent","memory","dpr"];
const hashes = ["buildHash","indexHash","replayHash"];

export function verify({ meta:m, frames }, task, race, exploratory = false) {
  const label = task.result;
  for (const key of ["action","id","name","engine"]) assert.equal(m[key],task[key],label+" "+key);
  assert.equal(m.runtime,task.engine,label+" runtime");
  assert.equal(m.requested.join("x"),task.size,label+" requested size");
  assert.equal(m.dpr,1,label+" DPR");
  assert.equal(m.expected,task.id === "fleet" ? 21 : 4,label+" fleet");
  assert.equal(m.startTick,300,label+" warm-up");
  assert.equal(m.endTick,300 + 60*task.seconds,label+" window");
  assert.equal(m.params,(task.action === "auto" ? "touch=0&telemetry=0" : fixed) + "&engine="+task.engine +
    (task.preset && task.action !== "auto" ? "&preset="+task.preset : ""),label+" settings");
  for (const key of hashes) assert.match(m[key],/^[a-f0-9]{64}$/,label+" "+key);
  assert.equal(m.replayHash,race.digest,label+" replay");
  assert.ok(m.readyMs > 0 && Number.isFinite(m.readyMs),label+" dock");
  assert.ok(m.loadedBytes > 0,label+" payload");
  assert.equal(m.loadedBytes,m.resources.reduce((n,r)=>n+r.body,0),label+" loaded bytes");
  if (!exploratory) assert.ok(m.resources.every(r=>Number.isSafeInteger(r.body) &&
    Number.isSafeInteger(r.decoded) && r.body>=0 && r.decoded>=0),label+" invalid resource sizes");
  if (!exploratory) {
    assert.ok(m.gate?.length >= 2,label+" missing preflight");
    if (m.cpu.includes("Apple"))
      assert.ok(m.gate.slice(-2).every(s=>Number.isFinite(s.gpuPct)),label+" missing GPU preflight");
    assert.ok(frames.every(f=>Number.isFinite(f.scale)),label+" missing scene scale");
    if (task.action !== "auto") assert.equal(m.quality,"high",label+" graphics quality");
  }
  if (m.gate) {
    assert.ok(quiet(m.gate),label+" busy host");
    assert.ok(m.activity?.length >= task.seconds/3,label+" incomplete host activity");
  }
  if (m.engine === "unity") {
    assert.equal(m.config.preset,task.preset,label+" preset");
    assert.equal(m.config.samples,4,label+" MSAA");
    assert.equal(m.config.boats,m.expected,label+" rendered boats");
    assert.ok(m.config.reflections > 0,label+" reflections");
  } else {
    assert.ok(m.config.ready && m.config.trees > 0 && m.config.houses > 0 && m.config.yachts > 0,
      label+" missing scenery");
  }
  checkTrack(frames, race.track);
  const stats = checkRun(m,frames);
  assert.deepEqual(stats,m.stats,label+" recomputed frame timings");
  if (task.action === "gpu") {
    assert.ok(m.timerQuery,label+" unsupported GPU timer");
    const samples = frames.filter(f=>Number.isFinite(f.gpuMs)).map(f=>f.gpuMs);
    assert.ok(samples.length >= .97*frames.length,label+" missing GPU samples");
    const {frames:count,meanMs,p50,p95,p99} = frameStats(samples);
    assert.deepEqual(m.gpuTime,{count,meanMs,p50,p95,p99},label+" recomputed GPU times");
  }
  return {
    folder:label, engine:m.engine, date:m.date, course:m.id, size:task.size, preset:task.preset,
    ...stats, readyMs:m.readyMs, loadedBytes:m.loadedBytes,
    decodedBytes:m.resources.reduce((n,r)=>n+(r.decoded ?? 0),0),
    sceneBytes:m.resources.find(r=>r.path==="/Build/engine.data")?.body,
    wasmBytes:m.resources.find(r=>r.path==="/Build/engine.wasm")?.body,
    gpuMean:m.gpuTime?.meanMs,
    gpu50:m.gpuTime?.p50, gpu95:m.gpuTime?.p95, gpuSamples:m.gpuTime?.count,
    loadBefore:m.startLoad[0], loadAfter:m.endLoad[0],
    gateEndedAt:m.gate?.length ? new Date(m.gate.at(-1).time).toISOString() : undefined,
    preflightIdle:m.gate ? Math.min(...m.gate.slice(-2).map(a=>a.idle)) : undefined,
    preflightGpuPct:m.gate?.at(-1)?.gpuPct == null ? undefined : Math.max(...m.gate.slice(-2).map(a=>a.gpuPct)),
    sessionIdle:m.activity ? median(m.activity.map(a=>a.idle)) : undefined,
    saturated:m.activity?.filter(a=>a.idle<.1).length,
  };
}

export function pairing(baseline, candidate) {
  assert.ok(baseline.length === pairs && candidate.length === pairs, "Incomplete comparison");
  const summary = rows => Object.fromEntries(sampleKeys.filter(k=>k in rows[0] && rows[0][k] != null)
    .map(k => [k,median(rows.map(r=>r[k]))]));
  const a = summary(baseline), b = summary(candidate);
  const changes = candidate.map((run,i) => 100*(run.fps-baseline[i].fps)/baseline[i].fps);
  const wins = changes.filter(v=>v>0).length;
  const losses = changes.filter(v=>v<0).length;
  const pairedPct = median(changes);
  // A ceiling can conceal a throughput difference. Do not infer one from sub-Hz jitter.
  const verdict = Math.min(a.fps,b.fps) >= 59.4 ? "ceiling" :
    pairedPct >= 5 && wins >= 3 ? "faster" : pairedPct <= -5 && losses >= 3 ? "slower" : "inconclusive";
  return { baseline:a, candidate:b, pairedPct, changes, wins, losses, verdict };
}

export async function compare(prefix, phases, root, exploratory = false) {
  const result = { prefix, exploratory, hardware:null, builds:{}, tracks:{}, trials:[], comparisons:[] };
  const races = {};
  for (const phase of phases) {
    if (!["time","auto","tune","gpu","stress"].includes(phase)) throw Error("Unknown timing phase "+phase);
    const groups = new Map();
    let previous = 0;
    for (const task of schedule(prefix,phase)) {
      const run = JSON.parse(readFileSync(resolve(root,task.result,"run.json")));
      const m = run.meta;
      races[task.id] ??= loadRace(root,m.replayHash);
      assert.equal(races[task.id].id,task.id,"Different reference course");
      const row = verify(run,task,races[task.id],exploratory);
      const date = Date.parse(row.date);
      assert.ok(date > previous,task.result+" unexpected trial order");
      previous = date;
      const system = Object.fromEntries(hardware.map(key=>[key,m[key]]));
      result.hardware ??= system;
      assert.deepEqual(system,result.hardware,"Hardware or browser changed");
      result.builds[m.engine] ??= m.buildHash;
      result.tracks[task.id] ??= m.replayHash;
      assert.equal(result.builds[m.engine],m.buildHash,"Mixed builds");
      assert.equal(result.tracks[task.id],m.replayHash,"Mixed inputs");
      const key = task.id+"-"+task.size;
      if (!groups.has(key)) groups.set(key,{course:task.id,size:task.size,baseline:[],candidate:[]});
      const slot = m.engine === "three" || task.preset === "reference" ? "baseline" : "candidate";
      const group = groups.get(key);
      group[slot].push(row);
      result.trials.push({phase,pair:group[slot].length,slot,...row});
    }
    for (const {course,size,baseline,candidate} of groups.values()) {
      const stats = pairing(baseline,candidate);
      if (exploratory) stats.verdict = "exploratory";
      if (phase === "gpu") stats.verdict = "diagnostic";
      result.comparisons.push({phase,course,size,...stats});
    }
  }
  result.startup = {};
  for (const engine of ["three","unity"]) {
    const timed = result.trials.filter(r=>r.engine === engine && r.phase === "time");
    if (!timed.length) continue;
    const range = key => {
      const a = timed.map(r=>r[key]);
      return {median:median(a),min:Math.min(...a),max:Math.max(...a)};
    };
    result.startup[engine] = {runs:timed.length,readyMs:range("readyMs"),bytes:range("loadedBytes"),
      decodedBytes:range("decodedBytes")};
    if (engine==="unity" && !exploratory) {
      assert.ok(timed.every(r=>r.sceneBytes>0 && r.wasmBytes>0),"Missing Unity resources");
      result.startup[engine].sceneBytes = range("sceneBytes");
      result.startup[engine].wasmBytes = range("wasmBytes");
    }
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const exploratory = args[0] === "--exploratory";
  const [prefix,...phases] = exploratory ? args.slice(1) : args;
  if (phases.includes("stress") && phases.length!==1)
    throw Error("Analyse the optional 4K phase separately to preserve the primary comparison");
  const root = resolve(process.env.RESULTS_DIR || ".artifacts/unity-port/results");
  const report = await compare(prefix,phases.length ? phases : ["time","auto","tune","gpu"],root,exploratory);
  if (exploratory) console.warn("Uncontrolled pilot. Do not use to claim a speedup.");
  const out = resolve(root,prefix+(phases[0]==="stress" ? "-stress" : "-timing"));
  writeFileSync(out+".json",JSON.stringify(report,null,2)+"\n");
  const columns = Object.keys(report.trials[0]);
  writeFileSync(out+".csv",[columns,...report.trials.map(row=>columns.map(k=>row[k]))]
    .map(row=>row.join(",")).join("\n")+"\n");
  console.table(report.comparisons.map(({phase,course,size,baseline:a,candidate:b,pairedPct,wins,verdict}) =>
    ({phase,course,size,base:a.fps,unity:b.fps,paired:+pairedPct.toFixed(2),wins,verdict})));
  console.log(report.startup);
}
