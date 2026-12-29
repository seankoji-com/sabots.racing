import { clamp, radians, unit } from "../sim/math";
import { swing, type Mooring } from "../sim/mooring";
import type { Footprint, HarbourChart } from "./chart";
import { CLUBS } from "./clubs";
import { CROSSINGS, footing, LIGHTS } from "./crossings";

const cell = (x: number, z: number) => Math.floor(x / 64) + 1024 * Math.floor(z / 64);
const random = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function contains(ring: number[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i + 1], b = ring[j + 1];
    if ((a > z) !== (b > z) && x < ring[i] + (z - a) * (ring[j] - ring[i]) / (b - a)) inside = !inside;
  }
  return inside;
}

interface Obstruction {
  x: number; z: number; c: number; s: number; rx: number; rz: number;
  buoy?: Mooring;
}

export const pierWidth = (pier: Footprint) => clamp(pier[3] * .1 || 1.7, 1, 28);

// The shore polygon stops at each abutment. Join it to the separately
// mapped pontoon with the same covered walkway the sailor sees.
export const QUAY = [
  [6, 3713, -2570, 8.5, 80], [5, 3758, -2575, 8.2, 80],
  [4, 3804, -2580, 8, 81], [3, 3851, -2585, 7, 80], [2, 3898, -2591, 3, 79],
] as const;
const walkways = QUAY.map(([, x, z, heading, length]): Footprint => {
  const d = unit(heading);
  return [x - d.x * length / 2, z - d.z * length / 2, length * 10, 140, radians(90 - heading) * 1000];
});

/** Navigation and scenery use the same pier envelopes and moorings. Index
 * them once. A helm tick looks only in the current 64 m square. */
export class Berths {
  readonly piers: Footprint[];
  readonly boats: Mooring[] = [];
  private readonly index = new Map<number, Obstruction[]>();
  time = 0;

  constructor(chart: HarbourChart, public from: number) {
    this.piers = chart.data.piers.concat(walkways);
    for (const pier of this.piers) {
      this.add(pier[0], pier[1], pier[2] / 20, pierWidth(pier) / 2, pier[4] * .001);
    }
    for (const span of CROSSINGS) for (const along of span.piers) {
      const [x, z, w, d, angle] = footing(span, along);
      this.add(x, z, w / 20, d / 20, angle / 1000);
    }
    for (const { x, z } of LIGHTS) this.add(x, z, 2.1, 2.1, 0);
    // Leave room to swing even in a wind from the opposite quarter.
    const moor = (b: Mooring) => {
      const { x, z, length } = b;
      if (Math.min(chart.distance(x, z), this.pierClearance(x, z)) < 1.4 * length + 1.5) return;
      const neighbours = this.index.get(cell(x, z));
      if (neighbours?.some(o => o.buoy && Math.hypot(o.x - x, o.z - z) < .79 * (o.buoy.length + length))) return;
      this.boats.push(b);
      this.add(x, z, length * .48, length * (b.motor ? .16 : .14), 0, b);
    };
    // A club just added has nowhere to launch until it has been surveyed (survey.ts), which this is part of.
    const launches = CLUBS.map(club => club.launch).filter(Boolean);
    for (const boat of chart.data.yachts) {
      if (launches.every(launch => Math.hypot(launch.x - boat.x, launch.z - boat.z) > 2 * boat.length + 6)) moor(boat);
    }
    // Keep the buoy fields clear of both ferry lanes, including the
    // wider footprint of the double-ended ferries on the Manly run.
    const lanes = new Set<number>();
    for (const { points } of chart.data.routes) {
      for (let j = 2; j < points.length; j += 2) {
        const x = points[j - 2], z = points[j - 1], dx = points[j] - x, dz = points[j + 1] - z;
        const steps = Math.ceil(Math.hypot(dx, dz) / 10);
        for (let k = 0; k < steps; k++) {
          for (const sx of [-30, 30]) for (const sz of [-30, 30]) lanes.add(cell(x + k * dx / steps + sx, z + k * dz / steps + sz));
        }
      }
    }
    for (const ring of chart.data.moorings) {
      const xs = ring.filter((_, i) => !(i % 2)), zs = ring.filter((_, i) => i % 2);
      const east = Math.max(...xs), north = Math.max(...zs);
      for (let ix = Math.min(...xs) + 10; ix < east; ix += 38) {
        for (let iz = Math.min(...zs) + 10; iz < north; iz += 38) {
          const x = ix + random(ix, iz) * 17, z = iz + random(iz, ix) * 17;
          if (x * x + z * z < 1500 ** 2 || lanes.has(cell(x, z)) || !contains(ring, x, z)) continue;
          // Nobody moors where the clubs put their boats in.
          if (launches.some(launch => Math.hypot(launch.x - x, launch.z - z) < 45)) continue;
          moor({ x, z, length: 6.8 + 7 * random(ix + 17, iz), phase: 2 * Math.PI * random(ix, iz + 32),
            motor: random(iz - 21, ix) < .29, hull: Math.floor(random(ix + 81, iz) * 8), mapped: false });
        }
      }
    }
  }

  private add(x: number, z: number, rx: number, rz: number, a: number, buoy?: Mooring) {
    const box = { x, z, rx, rz, c: Math.cos(a), s: Math.sin(a), buoy };
    const r = Math.hypot(rx, rz) + 44 + (buoy ? .9 * buoy.length : 0);
    for (let i = Math.floor((x - r) / 64); i <= Math.floor((x + r) / 64); i++) {
      for (let j = Math.floor((z - r) / 64); j <= Math.floor((z + r) / 64); j++) {
        const key = i + 1024 * j;
        if (!this.index.has(key)) this.index.set(key, []);
        this.index.get(key)!.push(box);
      }
    }
  }

  pierClearance(x: number, z: number) {
    return this.clearance(x, z, false);
  }

  clearance(x: number, z: number, afloat = true) {
    const here = this.index.get(cell(x, z));
    if (!here) return Infinity;
    let nearest = Infinity;
    for (const o of here) {
      let { c, s } = o, dx = x - o.x, dz = z - o.z;
      if (o.buoy) {
        if (!afloat) continue;
        const p = swing(o.buoy, this.time, this.from);
        dx = x - p.x; dz = z - p.z; c = p.east; s = p.north;
      }
      const u = Math.abs(dx * c + dz * s) - o.rx;
      const v = Math.abs(dz * c - dx * s) - o.rz;
      nearest = Math.min(nearest, u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v));
    }
    return nearest;
  }
}
