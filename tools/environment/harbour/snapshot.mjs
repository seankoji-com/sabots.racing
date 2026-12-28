// Pack the four downloaded Overpass replies and the original Terrarium tiles
// together so the production bake also works offline.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { tilesFor } from "../config.mjs";
import { sha256 } from "../inputs.mjs";
import { extent, zoom, source } from "./settings.mjs";

const input = process.argv[2];
if (!input) throw Error("Pass the directory containing the four extracts and Terrarium tiles");
const file = name => readFileSync(join(input, name));
const osm = {};
for (const name of ["port", "landmarks", "cover", "ferries"]) {
  const reply = JSON.parse(file(name + ".json"));
  if (reply.remark || !reply.elements.length) throw Error(name + ": incomplete response");
  osm[name] = {
    timestamp: reply.osm3s.timestamp_osm_base,
    elements: reply.elements.filter(e => name !== "port" || e.id === 15522136)
      .map(({ id, type, tags, members, geometry, lat, lon }) => ({ id, type, tags, members, geometry, lat, lon })),
  };
}
const tiles = {};
for (const { x, y } of tilesFor(extent, zoom)) {
  const name = `dem-${zoom}-${x}-${y}.png`;
  tiles[name] = file(name).toString("base64");
}
const archive = gzipSync(JSON.stringify({ osm, tiles }), { level: 9 });
console.log(archive.length, sha256(archive));
writeFileSync(source, archive);
