#!/usr/bin/env node
import { spawn,execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { summarise } from "./analyse.mjs";
import { identifier } from "./plan.mjs";

const [label,mode]=process.argv.slice(2);
assert.match(label||"",/^[a-zA-Z0-9_-]+$/,"Supply a fresh rehearsal name");
const quick=mode==="--quick";
assert.ok(!mode || quick);
const root=resolve(".artifacts/unity-port/river-check");
const stage=resolve(root,quick?"stage-mac-quick":"stage-mac");
const app=resolve(stage,".artifacts/unity-port/River Check.app");
const target=resolve(root,"rehearsals",label);
const info=resolve(app,"Contents/Info.plist");
const bundle=execFileSync("/usr/libexec/PlistBuddy",["-c","Print :CFBundleIdentifier",info],{encoding:"utf8"}).trim();
assert.equal(bundle,identifier);
execFileSync("codesign",["--verify","--deep","--strict",app]);
mkdirSync(resolve(root,"rehearsals"),{recursive:true});
mkdirSync(target);
const child=spawn(resolve(app,"Contents/MacOS/River Check"),["-screen-fullscreen","0","-force-metal",
  "-screen-width","1180","-screen-height","820","-river-output",target,"-logFile",resolve(target,"player.log")],
  {cwd:target,stdio:"ignore"});
const save=(name,object)=>writeFileSync(resolve(target,name),JSON.stringify(object,null,2)+"\n",{flag:"wx"});
save("process.json",{pid:child.pid,date:new Date().toISOString()});
console.log("River Check Mac",child.pid,target);
const timeout=setTimeout(()=>child.kill("SIGTERM"),quick?420000:1350000);
try {
  const [status]=await once(child,"exit");
  assert.equal(status,0,"Mac rehearsal did not finish. See failed.json and the local player log");
} finally { clearTimeout(timeout); }
const dirs=readdirSync(target,{withFileTypes:true}).filter(d=>d.isDirectory());
assert.equal(dirs.length,1);
const dir=resolve(target,dirs[0].name);
const log=readFileSync(resolve(target,"player.log"),"utf8");
assert.ok(!/Exception:|Shader error|failed to compile|DllNotFoundException/i.test(log),"Rehearsal player error");
if(quick) for(const engine of ["unity","three"]) for(const quality of ["low","high"]) {
  const png=readFileSync(resolve(dir,engine+"-"+quality+".png"));
  assert.ok(png.length>50000 && png.readUInt32BE(0)===0x89504e47,"Blank or missing "+engine+" scene");
}
const result=summarise(dir,root);
assert.equal(result.rehearsal,true);
assert.equal(result.quick,quick);
assert.ok(result.complete && !result.faults.length,"A rehearsal needs all 17 trials without a lost attempt");
save("passed.json",result);
console.log("Verified all",result.trials.length,"Mac rehearsal stages in",result.elapsed,"seconds");
