#!/usr/bin/env node
// Build a separate test product. Never open the shipping Capacitor project.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { root, assets, prepare } from "./prepare.mjs";
import { identifier } from "./plan.mjs";

const [target,option]=process.argv.slice(2);
assert.ok(["mac","ipad","simulator"].includes(target),"Choose mac, ipad or simulator");
const quick=option==="--quick";
assert.ok(!option || (target!=="ipad" && quick),"Short runs are for rehearsals only");
assert.equal(process.platform,"darwin");
assert.equal(process.arch,"arm64");
const ipad=target!=="mac";
const stage=resolve(root,"stage-"+target+(quick?"-quick":""));
const product=resolve(stage,".artifacts/unity-port");
const project=resolve(stage,"unity");
const version=readFileSync("unity/ProjectSettings/ProjectVersion.txt","utf8").match(/m_EditorVersion: (.+)/)[1];
const editor=process.env.UNITY_EDITOR||"/Applications/Unity/Hub/Editor/"+version+"/Unity.app/Contents/MacOS/Unity";
const run=(cmd,args,opts={})=>{
  const p=spawnSync(cmd,args,{stdio:"inherit",...opts});
  if(p.error)throw p.error;
  assert.equal(p.status,0,cmd+" failed");
};
const read=(p)=>readFileSync(p,"utf8");
const sha=p=>createHash("sha256").update(readFileSync(p)).digest("hex");
const filesUnder=parent=>readdirSync(parent,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  .map(f=>relative(parent,resolve(f.parentPath,f.name))).sort();

for (const item of ["regatta.bin","helm.js"])
  assert.ok(existsSync(resolve(root,"..",item)),"Run the asset bake and native rules build first");
const plan=await prepare(quick);
assert.equal(plan.identifier,identifier);
mkdirSync(product,{recursive:true});
const stamp=resolve(stage,"river-project.json");
if(existsSync(stamp)) {
  const meta=JSON.parse(read(stamp));
  assert.deepEqual(meta,{target,quick,identifier},"Wrong project checkout");
} else {
  assert.ok(!existsSync(project),"Will not overwrite an unrecognised project");
  writeFileSync(stamp,JSON.stringify({target,quick,identifier}),{flag:"wx"});
}
for(const file of ["regatta.bin","helm.js"]) {
  cpSync(resolve(root,"..",file),resolve(product,file));
  assert.equal(sha(resolve(root,"..",file)),sha(resolve(product,file)));
}
const mirror=(from,to)=>cpSync(from,to,{recursive:true,filter:path=>{
  const rel=relative(from,path);
  return !rel.startsWith("Generated") && !rel.startsWith("StreamingAssets") && !rel.endsWith(".DS_Store");
}});
mirror("unity/Assets",resolve(project,"Assets"));
mirror("unity/Packages",resolve(project,"Packages"));
mkdirSync(resolve(project,"ProjectSettings"),{recursive:true});
cpSync("unity/ProjectSettings/ProjectVersion.txt",resolve(project,"ProjectSettings/ProjectVersion.txt"));
const payload=resolve(project,"Assets/StreamingAssets/RiverCheck");
cpSync(assets,payload,{recursive:true});
// Preserve old build evidence. A changed filename in the Web player needs
// a clean staging directory rather than a stale asset silently coming along.
assert.deepEqual(filesUnder(payload).filter(f=>!f.endsWith(".meta")),filesUnder(assets),
  "Stale StreamingAssets in staged project");
const plugin=resolve(project,"Assets/Plugins");
if(ipad) {
  mkdirSync(resolve(plugin,"iOS"),{recursive:true});
  cpSync("unity/RiverCheck/Monitor.mm",resolve(plugin,"iOS/Monitor.mm"));
} else {
  const bundle=resolve(plugin,"macOS/RiverMonitor.bundle/Contents");
  mkdirSync(resolve(bundle,"MacOS"),{recursive:true});
  writeFileSync(resolve(bundle,"Info.plist"),`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${identifier}.monitor</string>
<key>CFBundleExecutable</key><string>RiverMonitor</string>
<key>CFBundlePackageType</key><string>BNDL</string>
<key>CFBundleVersion</key><string>1</string></dict></plist>\n`);
  run("xcrun",["--sdk","macosx","clang++","-std=c++17","-arch","arm64","-fobjc-arc","-fblocks",
    "-O2","-bundle","-framework","Cocoa","-framework","WebKit","-framework","QuartzCore",
    "unity/RiverCheck/Monitor.mm","-o",resolve(bundle,"MacOS/RiverMonitor")]);
  run("codesign",["--sign","-","--force",resolve(bundle,"..")]);
}
const log=resolve(stage,"editor.log");
run(editor,["-batchmode","-nographics","-quit","-job-worker-count","4",
  "-buildTarget",ipad?"iOS":"osxuniversal","-projectPath",project,"-executeMethod",
  "TomTom.RiverBuild."+({mac:"Rehearse",ipad:"Export",simulator:"Simulate"})[target],"-logFile",log]);
assert.match(read(log),/River Check exported/);
if(!ipad) {
  const app=resolve(product,"River Check.app");
  run("codesign",["--verify","--deep","--strict",app]);
  console.log("Mac rehearsal ready",app);
} else {
  const exportDir=resolve(product,"iPad");
  const pbx=read(resolve(exportDir,"Unity-iPhone.xcodeproj/project.pbxproj"));
  for(const text of [identifier,"JavaScriptCore.framework","WebKit.framework","Monitor.mm"])
    assert.ok(pbx.includes(text),"Missing "+text);
  assert.ok(!pbx.includes("com.seankoji.tomtom"),"Unexpected shipping identifier");
  const payload=resolve(exportDir,"Data/Raw/RiverCheck");
  assert.ok(existsSync(resolve(payload,"Web/index.html")));
  assert.deepEqual(JSON.parse(read(resolve(payload,"plan.json"))),plan);
  console.log("Separate iPad project exported",exportDir);
}
