#!/usr/bin/env node
// Stage an isolated, self-contained WebKit workload. Never modify the regular
// app, its iOS project, or the production Three.js entry point on disk.
import { build } from "vite";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, cpSync } from "node:fs";
import assert from "node:assert/strict";
import { scenario, archiveRace } from "../scenario.mjs";
import { program } from "./plan.mjs";

export const root=resolve(".artifacts/unity-port/river-check");
export const assets=resolve(root,"payload");
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
function replace(source,needle,substitution) {
  assert.equal(source.split(needle).length,2,"The host has changed at "+needle);
  return source.replace(needle,substitution);
}

export async function prepare(quick) {
  const race=await scenario("sprint");
  const plan=program(race,quick);
  const web=resolve(assets,"Web");
  mkdirSync(assets,{recursive:true});
  archiveRace(root,race);
  const transformed=new Set();
  await build({
    // Reuse the host Vite config for asset URLs and gzip. Change only the
    // requested scene scale and observe the actual rendered target.
    plugins:[{name:"river-check",enforce:"pre",transform(code,id){
      if(id===resolve("src/main.ts")) {
        transformed.add("scale");
        const patched=replace(code,
          "  devicePixelRatio: window.devicePixelRatio,",
          '  devicePixelRatio: params.has("riverFixed") ? 1 : window.devicePixelRatio,');
        return patched+`
          const riverGL=renderer.getContext();
          const riverDefaultSamples=riverGL.getParameter(riverGL.SAMPLES);
          window.__riverSize=()=>picture ? picture.riverSize() : [canvas.width,canvas.height,riverDefaultSamples];
        `;
      }
      if(id===resolve("src/render/picture.ts")) {
        transformed.add("target");
        return replace(code,"get ratio() { return ratio; }",
          "get ratio() { return ratio; }, riverSize() { return [target.width, target.height, target.samples]; }");
      }
    }}],
    build:{outDir:web,emptyOutDir:true},logLevel:"warn",
  });
  assert.deepEqual(transformed,new Set(["scale","target"]));
  const index=resolve(web,"index.html");
  let html=readFileSync(index,"utf8");
  html=replace(html,"width=device-width, initial-scale=1","width=device-width, initial-scale=1, viewport-fit=cover");
  const data={events:race.events,options:race.options,steps:plan.steps,digest:plan.digest};
  const setup='<script>window.riverRace='+JSON.stringify(data).replaceAll("<","\\u003c")+
    ';</script><script src="/run.js"></script>';
  html=replace(html,"</head>",setup+"</head>");
  writeFileSync(index,html);
  cpSync(fileURLToPath(new URL("./run.js",import.meta.url)),resolve(web,"run.js"));
  // The page times the same rules script the Unity player runs.
  cpSync(resolve(root,"../helm.js"),resolve(web,"helm.js"));
  cpSync("node_modules/three/LICENSE",resolve(web,"three-license.txt"));
  const manifest={};
  for (const f of readdirSync(web,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())) {
    const path=resolve(f.parentPath,f.name);
    assert.ok(!f.name.endsWith(".map") && !f.name.startsWith("."),f.name);
    manifest[path.slice(web.length+1)]=hash(readFileSync(path));
  }
  for(const file of ["index.html","run.js","helm.js","environment/lane-cove.bin","environment/lane-cove.json","sailor.glb"])
    assert.ok(existsSync(resolve(web,file)),file);
  plan.webHash=hash(JSON.stringify(Object.entries(manifest).sort()));
  plan.helmHash=hash(readFileSync(resolve(root,"../helm.js")));
  writeFileSync(resolve(root,"web-manifest.json"),JSON.stringify(manifest,null,2)+"\n");
  writeFileSync(resolve(assets,"plan.json"),JSON.stringify(plan)+"\n");
  console.log(plan.identifier,plan.steps.length,"steps,",plan.quick?"short rehearsal":"full run",plan.digest);
  return plan;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await prepare(process.argv.includes("--quick"));
