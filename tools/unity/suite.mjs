#!/usr/bin/env node
// Reproducible, single-browser-at-a-time schedule. Each successful trial has its
// own unmodified sample log. A run cannot silently resume with a different build.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

export const scenarios = [
  ["sprint","1280x720"], ["fleet","2560x1440"], ["fleet","1280x720"], ["sprint","2560x1440"],
];
export const stressCases = [["sprint","3840x2160"],["fleet","3840x2160"]];
export const captures = [240,1080,1720,2400,3600];
export const pairs = 4;

export function schedule(prefix, phase) {
  if (!/^[a-z0-9_]+$/i.test(prefix)) throw Error("Choose a short label for this suite");
  const run = [];
  const add = (test,id,size,label,action,seconds,shots=captures) => {
    const engine = test === "reference" ? "unity" : test;
    const name = prefix+"_"+label+(test === "reference" ? "_full" : "");
    run.push({ name, engine, id, size, action, seconds, shots,
      preset: test === "reference" ? "reference" : engine === "unity" ? "balanced" : "",
      result:[name,engine,id,size].join("-") });
  };
  if (["time","gpu","auto","stress"].includes(phase)) {
    const cases = phase === "stress" ? stressCases :
      phase === "gpu" ? scenarios.filter(([,size]) => size === "1280x720") : scenarios;
    for (let round = 0; round < pairs; round++) {
      for (let n = 0; n < cases.length; n++) {
        const i = (round+n)%cases.length;
        const [id,size] = cases[i];
        const order = (round+i)%2 === 0 ? ["three","unity"] : ["unity","three"];
        for (const engine of order)
          add(engine,id,size,phase+(round+1),phase === "stress" ? "time" : phase,phase === "gpu" ? 15 : 30);
      }
    }
  } else if (phase === "tune") {
    for (let round=0; round<pairs; round++) {
      const order = round%2 === 0 ? ["reference","unity"] : ["unity","reference"];
      for (const engine of order) add(engine,"fleet","2560x1440","tune"+(round+1),"time",30);
    }
  } else if (phase === "stills") {
    for (const [id,size] of scenarios)
      for (const engine of ["three","unity"]) add(engine,id,size,"photos","stills",30);
    add("reference","fleet","1280x720","photos","stills",30);
    add("reference","fleet","2560x1440","photos","stills",30);
  } else if (phase === "motion" || phase === "motion2x") {
    // Sample each simulation at 30 Hz. This is for judging motion, never throughput.
    const shots = Array.from({length:120},(_,i) => 1580 + 2*i);
    for (const engine of ["three","unity"]) add(engine,"sprint",
      phase === "motion" ? "1280x720" : "2560x1440","motion","stills",30,shots);
  } else throw Error("Use time, auto, gpu, tune, stress, stills, motion or motion2x");
  return run;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const resume = args[0] === "--resume";
  const [prefix, ...phases] = resume ? args.slice(1) : args;
  if (!phases.length) throw Error("Specify a suite label followed by one or more phases");
  const root = resolve(".artifacts/unity-port/results");
  mkdirSync(root, {recursive:true});
  const plan = phases.flatMap(phase => schedule(prefix,phase));
  if (new Set(plan.map(task=>task.result)).size !== plan.length) throw Error("Repeated phase");
  const manifest = resolve(root,prefix+"_"+phases.join("_")+".json");
  if (resume) assert.deepEqual(JSON.parse(readFileSync(manifest)),plan,"Schedule changed");
  let started = false;
  for (const task of plan) {
    const folder = resolve(root,task.result);
    if (existsSync(folder)) {
      if (!resume || started || !existsSync(resolve(folder,"run.json")))
        throw Error("Result directory already exists " + task.result);
    } else started = true;
  }
  if (!resume) writeFileSync(manifest,JSON.stringify(plan,null,2),{flag:"wx"});
  const hashes = new Map(), tracks = new Map();
  for (const [i,task] of plan.entries()) {
    const {engine,id,size,name,preset,seconds,action,shots,result} = task;
    console.log(new Date().toISOString(),i+1,"/",plan.length,result);
    if (!existsSync(resolve(root,result,"run.json"))) {
      const child = spawnSync(process.execPath,["tools/unity/bench.mjs",engine,id,name,action,size],{
        stdio:"inherit",env:{ ...process.env,WARMUP:"5",SECONDS_MEASURED:String(seconds),
          UNITY_QUALITY:preset,SHOTS:shots.join(",") },
      });
      if (child.error) throw child.error;
      if (child.status !== 0) throw Error("Benchmark failed: "+result);
    }
    const {meta} = JSON.parse(readFileSync(resolve(root,result,"run.json")));
    assert.deepEqual([meta.engine,meta.id,meta.name,meta.action,meta.requested.join("x")],
      [engine,id,name,action,size],"Unexpected trial");
    if (hashes.has(engine) && hashes.get(engine) !== meta.buildHash) throw Error("Game changed during suite");
    if (tracks.has(id) && tracks.get(id) !== meta.replayHash) throw Error("Input changed during suite");
    hashes.set(engine,meta.buildHash);
    tracks.set(id,meta.replayHash);
  }
}
