#!/usr/bin/env node
// From the repository root, with an already licensed Unity 6 editor.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { sourceStamp } from "./stamp.mjs";

const platforms = process.argv.slice(2).filter(name=>name!=="--quick");
/** Pack loosely, to look at. See pack.mjs. */
const quick = process.argv.includes("--quick") ? ["--quick"] : [];
if (!platforms.length) platforms.push("web");
assert.ok(platforms.every(name=>["web","mac"].includes(name)),"Expected web or mac");
assert.equal(new Set(platforms).size,platforms.length,"Duplicate build target");
if (platforms.includes("mac")) assert.equal(process.platform,"darwin","Build the Apple silicon edition on macOS");
const project = resolve("unity");
const version = readFileSync(resolve(project,"ProjectSettings/ProjectVersion.txt"),"utf8").match(/m_EditorVersion: (.+)/)[1];
const editor = process.env.UNITY_EDITOR || "/Applications/Unity/Hub/Editor/"+version+"/Unity.app/Contents/MacOS/Unity";
accessSync(editor,constants.X_OK);
const root = resolve(".artifacts/unity-port");
mkdirSync(root,{recursive:true});

function run(command,...args) {
  const child = spawnSync(command,args,{stdio:"inherit"});
  if (child.error) throw child.error;
  if (child.status !== 0) throw Error(command+" failed with "+(child.signal ?? child.status));
}
const tool = (name,...args) => run(process.execPath,"tools/unity/"+name+".mjs",...args);
tool("bake");
if (platforms.includes("mac")) tool("native");
for (const target of platforms) {
  const web = target === "web";
  const log = resolve(root,"build-"+target+".log");
  const sources = sourceStamp();
  console.log("Building",target,"using Unity",version,"with log at",log);
  run(editor,"-batchmode","-nographics","-quit","-job-worker-count","4","-buildTarget",web?"webgl":"osxuniversal",
    "-projectPath",project,"-executeMethod",web?"TomTom.Build.Web":"TomTom.Build.Mac","-logFile",log);
  const built = readFileSync(log,"utf8").split("\n").find(line=>line.startsWith(web?"sabots.racing Web built":"sabots.racing Mac built"));
  assert.ok(built,"Unity did not report a successful build. Check "+log);
  console.log(built);
  if (web) {
    writeFileSync(resolve(root,"engine/built-from.json"),JSON.stringify({sources,unity:version.trim()}));
    tool("pack",...quick);
    run("npm","run","build:site","--","--outDir",".artifacts/unity-port/site");
  }
}
