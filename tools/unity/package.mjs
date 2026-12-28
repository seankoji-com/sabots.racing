#!/usr/bin/env node
// Make a self-contained browser edition. No local server, extensions or network access.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
const dir = resolve(".artifacts/unity-port/player");
const read = name => readFileSync(resolve(dir,name));
const text = name => read(name).toString("utf8");
const url = (name,type) => "data:"+type+";base64,"+read(name).toString("base64");

let html = text("index.html");
const entry = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
const styles = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/);
if (!entry || !styles) throw Error("Missing game entry or CSS");
const css = text(styles[1])
  .replace(/url\(\.\/([^()]+\.woff2?)\)/g, (_, file) =>
    "url("+url("assets/"+file,file.endsWith("2") ? "font/woff2" : "font/woff")+")")
  .replace(/url\((?:\.\.)?\/fleet\/river.jpg\)/g, () => "url("+url("fleet/river.jpg","image/jpeg")+")");
if (/url\((?!data:|#)/.test(css)) throw Error("Unexpected external CSS asset");
const code = text(entry[1]);
if (/\bimport\s*[(\s{]/.test(code)) throw Error("Expected one bundled game script for offline play");
html = html.replace(entry[0],"").replace(styles[0], () => "<style>"+css+"</style>")
  .replace(/<link rel="preload"[^>]*lane-cove-river-view.jpg"[^>]*>/,"");

const packed = {};
function add(name, type, filename = name) {
  packed[name] = [type,gzipSync(read(filename),{level:9}).toString("base64")];
}
for (const ext of ["wasm","data","loader.js","framework.js"])
  add(ext, ext === "wasm" ? "application/wasm" : ext === "data" ? "application/octet-stream" : "text/javascript", "Build/engine."+ext);
for (const [file,type] of [
  ["environment/lane-cove.json","application/json"],["environment/lane-cove.bin","application/octet-stream"],
  ["sailor.glb","model/gltf-binary"],["lane-cove-river-view.jpg","image/jpeg"],
  ["lilita-one-license.txt","text/plain"],["nunito-license.txt","text/plain"],["three-license.txt","text/plain"],
]) add(file, type);

async function openGame(files, credits) {
  const launch = document.getElementById("offline-start");
  document.querySelector("#dock").inert = true;
  try {
    if (!("DecompressionStream" in window)) throw Error("A recent browser with DecompressionStream is required.");
    const urls = {};
    for (const [name,[type,base64]] of Object.entries(files)) {
      const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(base64) : Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const buffer = await new Response(stream).arrayBuffer();
      urls[name] = URL.createObjectURL(new Blob([buffer],{type}));
      delete files[name];
    }
    window.tomTomBuild = urls;
    // The race and split-screen map both use the normal environment loader.
    // Only the two baked Lane Cove resources have local substitutes.
    const request = window.fetch.bind(window);
    window.fetch = (input,options) => {
      if (typeof input === "string" && /^environment\/lane-cove\.(bin(?:\.gz)?|json)$/.test(input))
        return request(urls[input.replace(/\.gz$/,"")],options);
      return request(input,options);
    };
    const creditPage = credits.replace(/href="([^"]+)"/g, (link,file) => {
      if (file === "./") return 'href="'+location.href.replaceAll('"',"%22")+'"';
      return urls[file] ? 'download="'+file.split("/").pop()+'" href="'+urls[file]+'"' : link;
    });
    document.querySelector("#credits-link").href = URL.createObjectURL(new Blob([creditPage],{type:"text/html"}));
    launch.remove();
  } catch (e) {
    launch.textContent = "Couldn’t unpack Tom Tom. Try opening this file in a current version of Chrome.";
    throw e;
  }
}

const start = '<div id="offline-start" role="status" style="position:fixed;right:16px;bottom:18px;padding:12px 15px;border-radius:10px;background:#12395a;color:white;z-index:500;font:600 15px system-ui">Unpacking Tom Tom…</div>';
const inline = s => s.replace(/<\/script/gi,"<\\/script");
const ready = "await (" + openGame.toString() + ")(" + JSON.stringify(packed) + "," + JSON.stringify(text("credits.html")) + ");\n";
html = html.replace("</body>",() => start+'<script type="module">'+inline(ready+code)+"</script></body>");
const dest = resolve(dir,"../Tom Tom.html");
writeFileSync(dest,html);
console.log("Standalone player", dest, Buffer.byteLength(html), "bytes");
