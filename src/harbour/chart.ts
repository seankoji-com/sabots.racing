// Port Jackson in true metres, +x east and +z north of the club course.
// The same shore drives the helm, weather, chart, scenery and ferry tracks.
import { clamp, mix } from "../sim/math";
import type { Mooring } from "../sim/mooring";

/** Afloat just off the club's rigging deck at Longueville. */
export const CLUB = { x: -76, z: 112 };

const SERVICE_IDS = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "CCLC"] as const;
export interface Service {
  id: typeof SERVICE_IDS[number];
  /** Alternating x,z coordinates in sailing order, out from the first terminal. */
  points: number[];
  stops: number[];
}

/** Centre, decimetre length and width, angle in milliradians from east towards north. */
export type Footprint = [number, number, number, number, number];
interface HarbourData {
  version: number;
  extent: { west: number; east: number; south: number; north: number };
  blocks: number;
  heads: number[];
  rings: number[][];
  ocean: number[];
  towers: { x: number; z: number; height: number; glass: boolean; outline: number[] }[];
  piers: Footprint[];
  moorings: number[][];
  yachts: Mooring[];
  routes: Service[];
}

const WEST = -18432, SOUTH = -6144, EAST = 14336, NORTH = 10240;
const WIDTH = EAST - WEST, HEIGHT = NORTH - SOUTH;
const HEIGHTS = WIDTH * HEIGHT / (32 * 32), COVER = WIDTH * HEIGHT / (16 * 16);
const BLOCKS = WIDTH * HEIGHT / (64 * 64);
const DEPTH = 63.5;
const HEADER = 12;

function invalid(reason: string): never { throw Error("Harbour chart: " + reason); }
function validPath(p: number[], min = 4) {
  return Array.isArray(p) && p.length >= min && p.length % 2 === 0 &&
    p.every(n => Number.isFinite(n) && Math.abs(n) < 20000);
}

function validRoute(r: Service) {
  if (!r || !SERVICE_IDS.includes(r.id) || !validPath(r.points, 6) || !validPath(r.stops) ||
      r.points.length > 10000 || r.stops.length > 100) return false;
  let stop = 0, length = 0;
  for (let i = 0; i < r.points.length; i += 2) {
    const x = r.points[i], z = r.points[i + 1];
    if (i) {
      const d = Math.hypot(x - r.points[i - 2], z - r.points[i - 1]);
      if (!d) return false;
      length += d;
    }
    if (x === r.stops[stop] && z === r.stops[stop + 1]) stop += 2;
  }
  return length > 300 && length < 40000 && stop === r.stops.length;
}

function footprint(p: number[], size: number) {
  return Array.isArray(p) && p.length === size && p.every(Number.isFinite) &&
    Math.abs(p[0]) < 20000 && Math.abs(p[1]) < 20000 && p[2] > 0 && p[2] < 4000 &&
    p[3] >= 0 && p[3] < 1500 && Math.abs(p[4]) < 6300;
}

// The raw fallback has no gzip trailer. Check every byte, including the
// open-water blocks, before enabling a multi-hour voyage.
function crc32(bytes: Uint8Array) {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let x = i;
    for (let j = 0; j < 8; j++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
    table[i] = x;
  }
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

export function readChart(buffer: ArrayBuffer) {
  if (buffer.byteLength < HEADER) invalid("missing header");
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x54544a31) invalid("unsupported chart version");
  const length = view.getUint32(4, true);
  if (length + HEADER > buffer.byteLength || length > 2_000_000) invalid("bad manifest length");
  if (crc32(new Uint8Array(buffer, HEADER)) !== view.getUint32(8, true)) invalid("damaged chart");
  const data: HarbourData = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, HEADER, length)));
  const e = data?.extent;
  if (data?.version !== 1 || e?.west !== WEST || e.east !== EAST || e.south !== SOUTH || e.north !== NORTH ||
      !Number.isInteger(data.blocks) || data.blocks < 1 || data.blocks > BLOCKS ||
      HEADER + length + HEIGHTS + COVER + BLOCKS * 2 + data.blocks * 256 !== buffer.byteLength) invalid("wrong extent or truncated chart");
  if (!validPath(data.heads) || data.heads.length !== 4 || data.heads[2] - data.heads[0] < 1500 ||
      data.heads[3] - data.heads[1] < 900 || !validPath(data.ocean) ||
      !Array.isArray(data.rings) || !data.rings.length || !data.rings.every(r => validPath(r, 6)) ||
      !Array.isArray(data.routes) || data.routes.length !== SERVICE_IDS.length || !data.routes.every(validRoute) ||
      new Set(data.routes.map(r => r.id)).size !== SERVICE_IDS.length ||
      !Array.isArray(data.piers) || !data.piers.every(p => footprint(p, 5)) ||
      !Array.isArray(data.yachts) || !data.yachts.length || !data.yachts.every(b => b &&
        Math.hypot(b.x, b.z) <= 1500 && Number.isFinite(b.phase) && b.length > 1 && b.length < 25 &&
        Number.isInteger(b.hull) && b.hull >= 0 && typeof b.motor === "boolean") ||
      !Array.isArray(data.towers) || !data.towers.every(t => t && validPath(t.outline, 6) && t.outline.length <= 512 &&
        Math.abs(t.x) < 20000 && Math.abs(t.z) < 20000 && t.height > 0 && t.height < 500 && typeof t.glass === "boolean") ||
      !Array.isArray(data.moorings) || !data.moorings.every(p => validPath(p, 6) && p.length <= 2048))
    invalid("missing or malformed features");
  const [sx, sz, nx, nz] = data.heads, outer = data.rings[0];
  const south = outer.findIndex((v, i) => !(i % 2) && v === sx && outer[i + 1] === sz);
  const north = outer.findIndex((v, i) => !(i % 2) && v === nx && outer[i + 1] === nz);
  if (south < 0 || north <= south || data.ocean[0] !== sx || data.ocean[1] !== sz ||
      data.ocean.at(-2) !== nx || data.ocean.at(-1) !== nz) invalid("disconnected harbour entrance");
  const heights = new Uint8Array(buffer, HEADER + length, HEIGHTS);
  const cover = new Uint8Array(buffer, heights.byteOffset + HEIGHTS, COVER);
  const offsets = new Uint16Array(BLOCKS);
  const start = cover.byteOffset + COVER;
  for (let i = 0; i < BLOCKS; i++) {
    offsets[i] = view.getUint16(start + i * 2, true);
    if (offsets[i] > data.blocks + 1) invalid("missing shore block");
  }
  const chart = new HarbourChart(data, heights, cover, offsets, new Int8Array(buffer, start + BLOCKS * 2));
  if (chart.distance(0, 0) < 30 || chart.distance(4185, -2212) > 0 || chart.distance(11200, 800) < 30) invalid("misplaced coastline");
  return chart;
}

export class HarbourChart {
  private readonly dx: number;
  private readonly dz: number;
  private readonly length: number;

  constructor(readonly data: HarbourData, private readonly heights: Uint8Array, private readonly cover: Uint8Array,
    private readonly offsets: Uint16Array, private readonly blocks: Int8Array) {
    const [x, z, x2, z2] = data.heads;
    this.length = Math.hypot(x2 - x, z2 - z);
    this.dx = (x2 - x) / this.length;
    this.dz = (z2 - z) / this.length;
  }

  /** Clearance inside the entrance. Only the span from South Head to North
   * Head closes the harbour. Its infinite extension would cut through bays. */
  entrance(x: number, z: number) {
    x -= this.data.heads[0];
    z -= this.data.heads[1];
    const along = x * this.dx + z * this.dz;
    return along < 0 || along > this.length ? Infinity : z * this.dx - x * this.dz;
  }

  private cell(i: number, j: number) {
    const k = this.offsets[(j >> 4) * (WIDTH >> 6) + (i >> 4)];
    if (k < 2) return k ? DEPTH : -DEPTH;
    return this.blocks[(k - 2) * 256 + (j & 15) * 16 + (i & 15)] * .5;
  }

  /** Signed metres of water to shore, negative on land, saturated beyond
   * 63.5 m. The Tasman Sea is real water here, even outside the entrance. */
  distance(x: number, z: number) {
    const u = (x - WEST) * .25 - .5, v = (z - SOUTH) * .25 - .5;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= WIDTH / 4 - 1 || j >= HEIGHT / 4 - 1) return -DEPTH;
    return mix(mix(this.cell(i, j), this.cell(i + 1, j), u - i),
      mix(this.cell(i, j + 1), this.cell(i + 1, j + 1), u - i), v - j);
  }

  /** Height before the foreshore profile is applied. */
  elevation(x: number, z: number) {
    const stride = WIDTH / 32;
    const u = clamp((x - WEST) / 32 - .5, 0, stride - 1.001);
    const v = clamp((z - SOUTH) / 32 - .5, 0, HEIGHT / 32 - 1.001);
    const i = Math.floor(u), j = Math.floor(v);
    const k = j * stride + i, h = this.heights;
    return mix(mix(h[k], h[k + 1], u - i), mix(h[k + stride], h[k + stride + 1], u - i), v - j);
  }

  landUse(x: number, z: number) {
    if (x < WEST || x >= EAST || z < SOUTH || z >= NORTH) return 1;
    return this.cover[Math.floor((z - SOUTH) / 16) * (WIDTH / 16) + Math.floor((x - WEST) / 16)];
  }
}
