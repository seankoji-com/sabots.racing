#!/usr/bin/env node
// Bundle only trusted project source. The Mac app reads the result from a Unity
// asset and runs the same fixed-step rules locally through JavaScriptCore.
import { build } from "vite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

const result = await build({
  configFile:false,publicDir:false,logLevel:"error",
  build:{ write:false,target:"es2022",lib:{entry:"unity/Native/helm.ts",name:"Helm",formats:["iife"]} },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap(o => o.output).filter(o => o.type === "chunk");
assert.equal(outputs.length,1,"Native rules must be self-contained");
const { sections } = JSON.parse(readFileSync("public/environment/lane-cove.json"));
const binary = readFileSync("public/environment/lane-cove.bin");
const heights = [sections.nearHeights, sections.farHeights].map(section=>{
  const values = Array.from({length:section.nx*section.nz},(_,i)=>binary.readUInt16LE(section.offset+2*i));
  assert.equal(values.length*2,section.bytes);
  return {section,values};
});
const source = "const tomTomHeights="+JSON.stringify(heights)+";\n" + outputs[0].code + "\nHelm.render;\n";
const ctx = {};
const render = runInNewContext(source,ctx,{timeout:3000,displayErrors:false});
assert.equal(typeof render,"function");
assert.equal(ctx.Helm.onBank(0,0),false,"start line must be on water");
const {section:s,values} = heights[0];
const hill = values.findIndex(v=>v*s.step-s.offsetMetres>10);
assert.ok(hill>=0);
assert.equal(ctx.Helm.onBank(s.west+(hill%s.nx)*s.cell,s.south+Math.floor(hill/s.nx)*s.cell),true);
const step = (event=0,keys=0,dt=1/60) => render(dt,16/9,keys,event,0,0);
const dock = step(-1);
assert.equal(dock[14],1);
assert.equal(dock[31],1);
const initial = step(1)[67];
for (let i=0; i<57; i++) step(0,1);
const after = step();
assert.equal(after[30],59);
assert.ok(Math.abs(initial-after[67])>2,"helm must steer");
assert.equal(after[14],4);
assert.ok(after.every(Number.isFinite));
assert.equal(step(2)[14],21);
const fleet = step(), firstMark = 64+22*26;
assert.deepEqual(Array.from({length:8},(_,i)=>fleet[firstMark+i*4+3]),[0,0,1,2,3,4,5,6]);
const free = step(3);
assert.equal(free[14],1);
assert.deepEqual(Array.from({length:free[15]},(_,i)=>free[firstMark+i*4+3]),
  [0,0,1,2,3,4,-6,-6,-7,-7,-7,-7,-11],
  "Free sail needs the six solid buoys, three pairs of gates and the cap");
assert.equal(step(1)[67],initial,"restart must restore the heading");
const dest = resolve(".artifacts/unity-port");
mkdirSync(dest,{recursive:true});
writeFileSync(resolve(dest,"helm.js"),source);
console.log("Standalone helm passed dock, steering, restart, Sprint, Full river and free sail.",source.length,"chars.");
