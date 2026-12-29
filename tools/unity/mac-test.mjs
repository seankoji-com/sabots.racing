#!/usr/bin/env node
// Launch the installed player binary with the same Metal renderer a sailor uses.
// The player drives its controls for 109 frames, saves five pictures and quits.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

assert.equal(process.platform,"darwin","Use the Apple silicon build host");
const label = process.argv[2] || "native-test";
if (!/^[a-z0-9_-]+$/i.test(label)) throw Error("Use a short test name");
const root = resolve(".artifacts/unity-port");
const here = resolve(root,label), log = resolve(here,"player.log");
mkdirSync(here);
const executable = resolve(root,"sabots.racing.app/Contents/MacOS/sabots.racing");
const arch = execFileSync("lipo",["-archs",executable],{encoding:"utf8"}).trim();
assert.equal(arch,"arm64");
const args = ["-screen-fullscreen","0","-screen-width","1280","-screen-height","720",
  "-force-metal","-tomtom-check",here,"-logFile",log];
// A batch-mode Mac player may never present a frame or invoke OnPostRender.
// Use a real window so the test also exercises the menus and their text.
const run = spawn(executable,args,{ cwd:here, stdio:"ignore" });
writeFileSync(resolve(here,"process.json"),JSON.stringify({pid:run.pid,started:new Date(),arch}));
console.log("Testing",arch,"player PID",run.pid);
let timedOut = false;
const timer = setTimeout(()=>{
  if (run.exitCode === null) { timedOut = true; run.kill("SIGTERM"); }
},120000);
const [code] = await once(run,"exit");
clearTimeout(timer);
assert.ok(!timedOut,"Timed out waiting for 109 Mac frames");
assert.equal(code,0,"Player did not finish its check");
const lines = readFileSync(log,"utf8").split("\n");
const message = lines.find(s=>s.startsWith("sabots.racing Mac passed"));
const issue = lines.find(s=>/Exception:|Shader error|failed to compile|Mac sailing check failed/i.test(s));
assert.ok(!issue,"Player reported an error: "+issue?.slice(0,250));
assert.ok(message && !message.includes("Null Device"),"No hardware player result");
const images = [];
for (const name of ["Dock","Sprint","Paused","Full-river","Free-sail"]) {
  const png = readFileSync(resolve(here,"Mac-"+name+".png"));
  assert.equal(png.toString("ascii",1,4),"PNG");
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.ok(width >= 900 && height >= 540 && png.length > 30000,"Missing picture at "+name);
  images.push({name,width,height,bytes:png.length});
}
writeFileSync(resolve(here,"passed.json"),JSON.stringify({arch,message,images},null,2));
console.log(message,images);
