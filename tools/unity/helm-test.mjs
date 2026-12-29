#!/usr/bin/env node
// Exercise the exact JavaScriptCore asset embedded in the native player, all
// the way to the finish. Rendering and frame timing have separate app tests.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { completeHelm } from "./scenario.mjs";

const artifact = resolve(".artifacts/unity-port");
const directory = resolve(artifact,"helm-test");
const jsc = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc";
const source = resolve(artifact,"helm.js");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

// Runs inside JavaScriptCore, with no Node or browser APIs.
function sail(render,race) {
  const {id,events,boats}=race;
  const course=id==="sprint"?1:2;
  const maskOf={ArrowLeft:1,ArrowRight:2};
  let mask=0, index=0, leg=0;
  const initial=render(0,16/9,0,course,0,0);
  const start=initial.length-16;
  if(initial[14]!==boats || initial[30]!==0 || initial[start]!==course) throw Error(id+" start");
  for(let tick=0;tick<race.tick+120;tick++) {
    while(index<events.length && events[index].tick===tick) {
      const e=events[index++], bit=maskOf[e.key];
      if(!bit || !["down","up"].includes(e.type)) throw Error(id+" unsupported control");
      mask=e.type==="down"?mask|bit:mask&~bit;
    }
    const packet=render(1/60,16/9,mask,0,0,0);
    if(packet[14]!==boats || packet[30]!==tick+1 || packet[start]!==course) throw Error(id+" tick "+tick);
    if(tick%60===0 && !packet.every(Number.isFinite)) throw Error(id+" invalid data");
    leg=Math.max(leg,packet[start+6]);
    if(packet[start+7]!==0) {
      if(packet[start+7]!==1 || leg<1) throw Error(id+" did not finish properly");
      const result={id,boats,tick:packet[30],finish:packet[start+2],place:packet[start+4],leg,events:index};
      const dock=render(0,16/9,0,-1,0,0);
      if(dock[14]!==1 || dock[31]!==1 || dock[start]!==0)throw Error(id+" dock reset");
      return result;
    }
  }
  throw Error(id+" finish timeout");
}

mkdirSync(directory,{recursive:true});
const results=[];
for (const id of ["sprint","fleet"]) {
  const race=await completeHelm(id);
  const {events,...expected}=race;
  const path=resolve(directory,id+".js");
  const script="print(JSON.stringify(("+sail.toString()+")(Helm.render,"+JSON.stringify(race)+")));";
  writeFileSync(path,script);
  const text=execFileSync(jsc,[source,path],{encoding:"utf8",timeout:180000,
    maxBuffer:1024*1024,stdio:["ignore","pipe","pipe"]});
  const result=JSON.parse(text.trim().split("\n").at(-1));
  assert.equal(result.id,id);
  assert.equal(result.boats,race.boats);
  assert.equal(result.place,race.place,id+" final placing");
  assert.equal(result.tick,race.tick,id+" finish tick");
  assert.ok(Math.abs(result.finish-race.finish)<.001,id+" finish time");
  assert.equal(result.events,events.length);
  results.push({expected,result,inputs:sha(JSON.stringify(events))});
  console.log("JavaScriptCore",id,result);
}
writeFileSync(resolve(directory,"passed.json"),
  JSON.stringify({helm:sha(readFileSync(source)),results},null,2)+"\n");
