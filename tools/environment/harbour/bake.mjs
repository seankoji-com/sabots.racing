// The navigable harbour, in the same true metres as the Lane Cove course.
// node tools/environment/harbour/bake.mjs  (offline, from the pinned archive)
import { readFileSync, writeFileSync } from "node:fs";
import { crc32, gunzipSync } from "node:zlib";
import { ORIGIN, OUT_DIR, toLocal } from "../config.mjs";
import { loadDem } from "../dem.mjs";
import { sha256 } from "../inputs.mjs";
import { area, boundingRectangle, points, ringsOf } from "../osm.mjs";
import { Grid, distanceTransform } from "../raster.mjs";
import { extent, zoom, source } from "./settings.mjs";

const archive = readFileSync(source);
if (sha256(archive) !== "febac14d504a326e06feeb90c1198940ccb923a1055df470a81c6a94a017113c") {
  throw Error("Port Jackson source differs from the pinned snapshot");
}
const { osm, tiles } = JSON.parse(gunzipSync(archive));
const elevation = loadDem(extent, zoom, name => Buffer.from(tiles[name], "base64"));
const { round, min, max, abs, hypot } = Math;
const port = osm.port.elements[0];
const rings = ringsOf(port).sort((a, b) => abs(area(b)) - abs(area(a)));
if (rings.some(r => r[0].key !== r.at(-1).key)) throw Error("Unclosed harbour outline");

// The OSM harbour relation is closed along a surveyed line across the entrance.
// Keep it on the chart, but extend the *physical* water all the way out past
// both headlands. Neither the terrain nor the wind should see a dam here.
const gateWay = 899661018;
const gate = points(port.members.find(m => m.ref === gateWay));
const coasts = osm.landmarks.elements.filter(e => e.tags.natural === "coastline" && e.id !== gateWay).map(points);
function seaward(start) {
  const chain = [start];
  while (coasts.length) {
    const key = chain.at(-1).key;
    const i = coasts.findIndex(r => r[0].key === key || r.at(-1).key === key);
    if (i < 0) break;
    const r = coasts.splice(i, 1)[0];
    chain.push(...(r[0].key === key ? r : r.reverse()).slice(1));
  }
  return chain;
}
const south = seaward(gate[0]), north = seaward(gate.at(-1));
const split = rings[0].findIndex(p => p.key === gate[0].key);
if (south.at(-1).z > -5000 || north.at(-1).z < 9000 || rings[0][split + gate.length - 1]?.key !== gate.at(-1).key) {
  throw Error("Check the two Heads against the new coastline");
}
const ocean = [...south, { x: extent.east + 64, z: south.at(-1).z },
  { x: extent.east + 64, z: north.at(-1).z }, ...north.reverse()];
const shoreline = [...rings[0].slice(0, split), ...ocean, ...rings[0].slice(split + gate.length)];
const physical = [shoreline, ...rings.slice(1)];

// A signed, half-metre distance texture at 4 m intervals. Far from the
// banks whole 64 m squares reduce to a single constant. Interpolate in the
// game for continuous shoaling, shelter, hull contact and rocks.
const water = new Grid(extent, 4);
water.fill(physical, 1);
if (!water.at(0, 0) || !water.at(11200, 800)) throw Error("Closed river or sea");
const { width, height } = water;
const bank = new Grid(extent, 4);
for (const ring of physical) bank.polyline(ring, 1);
const squared = distanceTransform(bank.data, width, height);
// Replace the stair-stepped distance at the waterline with the actual
// distance to the nearest OSM segment. Do this on both sides of a beach.
for (let i = 0; i < squared.length; i++) if (squared[i] < 25) squared[i] = 36;
for (const ring of physical) {
  for (let k = 1; k < ring.length; k++) {
    const a = ring[k - 1], b = ring[k], dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    if (!len2) continue;
    const left = max(0, bank.col(min(a.x, b.x)) - 7), right = min(width - 1, bank.col(max(a.x, b.x)) + 7);
    const top = min(height - 1, bank.row(max(a.z, b.z)) + 7);
    for (let j = max(0, bank.row(min(a.z, b.z)) - 7); j <= top; j++) {
      for (let i = left; i <= right; i++) {
        const x = extent.west + 4 * i + 2 - a.x, z = extent.south + 4 * j + 2 - a.z;
        const f = min(1, max(0, (x * dx + z * dz) / len2));
        const index = j * width + i;
        squared[index] = min(squared[index], ((x - dx * f) ** 2 + (z - dz * f) ** 2) / 16);
      }
    }
  }
}
const distance = new Grid(extent, 4, Int8Array);
for (let i = 0; i < squared.length; i++) {
  distance.data[i] = (water.data[i] ? 1 : -1) * min(127, max(1, round(Math.sqrt(squared[i]) * 8)));
}
const index = Buffer.alloc(width / 16 * (height / 16) * 2);
const blocks = [];
for (let j = 0; j < height; j += 16) {
  for (let i = 0; i < width; i += 16) {
    const block = new Int8Array(256);
    for (let row = 0; row < 16; row++) {
      const start = (j + row) * width + i;
      block.set(distance.data.subarray(start, start + 16), row * 16);
    }
    // 0 = land, 1 = open water, 2 and up index the packed squares.
    let entry;
    if (block.every(v => v === -127)) entry = 0;
    else if (block.every(v => v === 127)) entry = 1;
    else entry = blocks.push(Buffer.from(block.buffer)) + 1;
    index.writeUInt16LE(entry, 2 * (j / 16 * (width / 16) + i / 16));
  }
}

// Cover matches the Lane Cove classes. The mapped piers and mooring fields
// remain separate so the renderer can add detail only in nearby tiles.
const cover = new Grid(extent, 16);
cover.data.fill(1);
const piers = [], moorings = [];
const plots = [];
const xy = ({x, z}) => [round(x), round(z)];
const box = ({ x, z, w, d, angle }) => [round(x), round(z), round(w * 10), round(d * 10), round(angle * 1000)];
for (const e of osm.cover.elements) {
  const t = e.tags;
  if (t.man_made === "pier") {
    const p = points(e);
    if (p.length < 2) continue;
    const bounds = boundingRectangle(p);
    if (!bounds || bounds.w < 5 || bounds.w > 330 || abs(distance.at(bounds.x, bounds.z)) === 127) continue;
    if (bounds.d > 15 && p[0].key !== p.at(-1).key) {
      for (let i = 1; i < p.length; i++) {
        const part = boundingRectangle([p[i - 1], p[i]]);
        if (part?.w > 2) piers.push(box(part));
      }
    } else piers.push(box(bounds));
  } else if (t["seamark:type"] === "anchorage") {
    moorings.push(points(e).flatMap(xy));
  } else {
    const kind = t.natural === "wetland" ? 7 : t.natural === "bare_rock" ? 5
      : t.natural || t.landuse === "forest" || t.leisure === "nature_reserve" ? 2
      : t.landuse === "industrial" || t.landuse === "commercial" ? 9 : t.leisure === "marina" ? 6 : 3;
    const polygons = ringsOf(e);
    if (polygons.length) plots.push({ polygons, kind, size: max(...polygons.map(p => abs(area(p)))) });
  }
}
for (const { polygons, kind } of plots.sort((a,b) => b.size - a.size)) cover.fill(polygons, kind);
const towers = [];
for (const e of osm.landmarks.elements) {
  if (e.tags.natural === "beach") {
    for (const ring of ringsOf(e)) { cover.fill([ring], 4); cover.stroke(ring, 22, 4); }
  }
  if (!e.tags.building) continue;
  const shape = points(e);
  const b = boundingRectangle(shape);
  const h = Number.parseFloat(e.tags.height) || Number(e.tags["building:levels"]) * 3.35;
  if (!b || !(h >= 32) || b.w <= 6 || b.d <= 4) continue;
  // Retain the waterfront silhouettes, especially the curved facades at
  // Circular Quay. CCW outlines keep the front of each panel facing out.
  if (shape[0].key === shape.at(-1).key) shape.pop();
  if (area(shape) < 0) shape.reverse();
  const outline = shape.flatMap(({ x, z }) => [round(x * 10) / 10, round(z * 10) / 10]);
  const glass = ["glass", "mirror"].includes(e.tags["building:material"]);
  towers.push({ x: round(b.x), z: round(b.z), height: round(h), glass, outline });
}
// The source has isolated voids along the waterline (e.g. +335 and
// −297 m in adjacent pixels at Balmoral). Keep signed heights until the
// neighbourhood check. Clamping first turns these into cliffs and casts
// a wind shadow over the bay. Read an immutable source to avoid smearing
// the correction along a row. Use the river bake's 12 m tolerance.
const raw = new Grid(extent, 32, Float32Array);
for (let j = 0; j < raw.height; j++) {
  for (let i = 0; i < raw.width; i++) {
    raw.set(i, j, elevation(extent.west + (i + .5) * raw.cell, extent.south + (j + .5) * raw.cell));
  }
}
const heights = new Grid(extent, raw.cell);
const neighbours = new Float32Array(25);
for (let j = 0; j < raw.height; j++) {
  for (let i = 0; i < raw.width; i++) {
    let k = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      neighbours[k++] = raw.data[min(raw.height - 1, max(0, j + dj)) * raw.width + min(raw.width - 1, max(0, i + di))];
    }
    const median = neighbours.sort()[12];
    const h = raw.data[j * raw.width + i];
    heights.set(i, j, min(255, max(0, round(abs(h - median) > 12 ? median : h))));
  }
}

// Stitch the route members in sailing order. A stop can occur in the middle
// of a way, and a way can be shared in either direction by several services.
const routes = [];
for (const id of [3781117, 3781119, 3781118, 8929057, 4513985, 4509206, 3781116, 8920638, 18058457, 9027920]) {
  const e = osm.ferries.elements.find(r => r.type === "relation" && r.id === id);
  const stops = e.members.filter(m => m.type === "node").map(m => toLocal(m.lat,m.lon));
  const path = [];
  const gap = (a, b) => hypot(a.x - b.x, a.z - b.z);
  for (const m of e.members.filter(m => m.type === "way")) {
    const way = points(m), previous = path.at(-1) ?? stops[0];
    if (gap(way[0], previous) > gap(way.at(-1), previous)) way.reverse();
    if (gap(way[0], previous) > 10) throw Error("Gap on ferry " + id);
    path.push(...way.slice(path.length ? 1 : 0));
  }
  routes.push({ id: e.tags.ref, points: path.flatMap(xy), stops: stops.flatMap(xy) });
}
// Keep collisions independent of the optional, asynchronously loaded
// high-detail club scenery. Both renderers share these same moorings.
const river = JSON.parse(readFileSync(new URL("lane-cove.json", OUT_DIR), "utf8"));
if (river.origin.lat !== ORIGIN.lat || river.origin.lon !== ORIGIN.lon) throw Error("Club origin does not match the harbour");
const manifest = {
  version: 1, origin: ORIGIN, extent, blocks: blocks.length, osm: osm.port.timestamp,
  heads: [gate[0], gate.at(-1)].flatMap(xy), rings: rings.map(r => r.flatMap(xy)),
  ocean: ocean.flatMap(xy), towers, piers, moorings, yachts: river.yachts, routes,
};
const json = Buffer.from(JSON.stringify(manifest));
const header = Buffer.alloc(12);
header.write("TTJ1");
header.writeUInt32LE(json.byteLength, 4);
const data = Buffer.concat([header, json, heights.data, cover.data, index, ...blocks]);
data.writeUInt32LE(crc32(data.subarray(header.length)), 8);
console.log({ bytes: data.length, blocks: blocks.length, towers: towers.length, piers: piers.length, routes: routes.length, sha256: sha256(data) });
writeFileSync(new URL("port-jackson.bin", OUT_DIR), data);
