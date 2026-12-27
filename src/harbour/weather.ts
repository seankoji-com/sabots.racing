// A repeatable summer sea breeze, southerly or westerly. Sample the
// upwind terrain in metres, independently of the scenery's level of detail.
import type { Boat } from "../sim/boat";
import { approach, clamp, mix, radians, unit, wrap, type Point } from "../sim/math";
import type { HarbourChart } from "./chart";

export const BREEZES = [
  { from: 30, name: "Nor’easter" },
  { from: 175, name: "Southerly" },
  { from: 275, name: "Westerly" },
] as const;

const ramp = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/** Water before the first obstruction, not the distance to an arbitrary
 * 'rough water' zone. Step conservatively even when the chart saturates. */
export function fetchAlong(chart: HarbourChart, x: number, z: number, from: number, limit = 3600) {
  const dir = unit(from);
  let d = 0;
  while (d < limit) {
    const water = chart.distance(x + dir.x * d, z + dir.z * d);
    if (water <= 0) break;
    d += Math.max(3, water * .88);
  }
  return Math.min(d, limit);
}

function upwind(chart: HarbourChart, x: number, z: number, from: number) {
  const fetch = fetchAlong(chart, x, z, from);
  const dir = unit(from);
  let lee = 0;
  // Low beaches let more air through than the steep wooded northern shore.
  for (let d = fetch + 12; d < 650; d += 30) {
    const px = x + dir.x * d, pz = z + dir.z * d;
    if (chart.distance(px, pz) > 0) continue;
    const height = chart.elevation(px, pz) + (chart.landUse(px, pz) === 4 ? 1 : 10);
    lee = Math.max(lee, clamp(height * 8 / (d + 50), 0, 1) * (1 - d / 680));
  }
  return { fetch, lee };
}

/** How much of the entrance can send swell here without a headland
 * or island in the way? Integrate across the opening, not a half-plane. */
export function swellReach(chart: HarbourChart, x: number, z: number) {
  if (x < 5800 || z < -4200) return 0;
  const [sx, sz, nx, nz] = chart.data.heads;
  let exposure = 0;
  for (let i = 0; i < 11; i++) {
    const t = (i + .5) / 11;
    const dx = mix(sx, nx, t) - x, dz = mix(sz, nz, t) - z;
    const distance = Math.hypot(dx, dz);
    const projection = (dx * (nz - sz) - dz * (nx - sx)) / Math.hypot(nx - sx, nz - sz);
    if (distance > 5600 || projection < 0) continue;
    let clear = true;
    for (let s = 12; s < distance - 4;) {
      const d = chart.distance(x + dx * s / distance, z + dz * s / distance);
      if (d < 0) { clear = false; break; }
      s += Math.max(4, d * .8);
    }
    if (clear) exposure += (1 - ramp(distance / 5600)) * Math.exp(-distance / 3800);
  }
  return clamp(exposure / 8, 0, 1);
}

export function exposureAt(chart: HarbourChart, { x, z }: Point, from: number) {
  const left = upwind(chart, x, z, from - 17);
  const direct = upwind(chart, x, z, from);
  const right = upwind(chart, x, z, from + 17);
  return {
    lee: (left.lee + 2 * direct.lee + right.lee) / 4,
    bend: (left.lee - right.lee) * 9,
    fetch: (left.fetch + 2 * direct.fetch + right.fetch) / 4,
    swell: swellReach(chart, x, z),
  };
}

export interface Wave {
  /** Propagation vector (sim metres), angular frequency, height above mean, phase. */
  x: number; z: number; omega: number; amplitude: number; phase: number;
}

// Dispersion for deep water. Swell comes from seaward even on a westerly.
// Wave trains keep their bearing as the wind flicks about, so their phase
// never rotates around the origin several kilometres from the sailor.
function train(length: number, from: number, phase: number): Wave {
  const d = unit(from + 180), k = 2 * Math.PI / length;
  return { x: d.x * k, z: d.z * k, omega: Math.sqrt(9.81 * k), amplitude: 0, phase };
}

export class Sea {
  readonly waves: Wave[];
  private aim: ReturnType<typeof exposureAt>;
  private nextSounding = 0;
  private lee: number;
  private bend: number;
  fetch: number;
  swell: number;
  /** Local breeze before small moving gust patches, in knots. */
  speed: number;
  from: number;
  /** Amplitude of the shorter wind-driven chop relative to the river. */
  chop = 1;
  constructor(chart: HarbourChart, at: Point, readonly prevailing: number, readonly knots: number) {
    this.waves = [train(7.8, prevailing - 13, 3.8), train(12.6, prevailing + 9, 1.1),
      train(20, prevailing + 2, 5.4), train(68, 119, 2.3), train(103, 109, .3)];
    this.aim = exposureAt(chart, at, prevailing);
    ({ lee: this.lee, bend: this.bend, fetch: this.fetch, swell: this.swell } = this.aim);
    this.speed = knots;
    this.from = prevailing;
    this.update(chart, at, 0, 0);
  }

  update(chart: HarbourChart, at: Point, time: number, dt: number) {
    // A slow backing and veering of the whole pressure field, with smaller
    // eddies that move across the sailor more quickly in disturbed air.
    const along = at.x * .002 + at.z * .003;
    const shift = 4.1 * Math.sin(time / 47 + along) + 2.2 * Math.sin(time / 17 - along * .74);
    if (time >= this.nextSounding) {
      this.aim = exposureAt(chart, at, this.prevailing + shift);
      this.nextSounding = time + .45;
    }
    this.lee = approach(this.lee, this.aim.lee, .65, dt);
    this.bend = approach(this.bend, this.aim.bend, .48, dt);
    this.fetch = approach(this.fetch, this.aim.fetch, .18, dt);
    this.swell = approach(this.swell, this.aim.swell, .3, dt);
    this.from = wrap(this.prevailing + shift + this.bend + this.lee * 4 * Math.sin(time / 4.6 + along * 5));
    const puff = .058 * Math.sin(time / 8 + along * 2) + .052 * Math.sin(time / 23 - along * 3);
    this.speed = this.knots * (1 - .46 * this.lee) * (1 + puff);
    const reach = Math.sqrt(Math.min(1, this.fetch / 2250));
    this.chop = (.74 + .37 * reach) * (1 - .19 * this.lee);
    const build = reach * (this.knots / 12) ** 1.5;
    this.waves[0].amplitude = .084 * build;
    this.waves[1].amplitude = .067 * build;
    this.waves[2].amplitude = .045 * build * reach;
    this.waves[3].amplitude = .32 * this.swell;
    this.waves[4].amplitude = .195 * this.swell;
  }

  /** Climbing a wave costs speed. Running down the face gives some back.
   * The matching pitch and roll come from the rendered surface slope. */
  ride(boat: Boat, time: number, dt: number) {
    const heading = radians(boat.heading), dx = Math.sin(heading), dz = Math.cos(heading);
    let rise = 0, cross = 0;
    for (const w of this.waves) {
      const slope = w.amplitude * Math.cos(w.x * boat.x + w.z * boat.z - w.omega * time + w.phase);
      rise += slope * (w.x * dx + w.z * dz);
      cross += slope * (w.x * dz - w.z * dx);
    }
    boat.speed = Math.max(.08, boat.speed - (rise * 3.6 + Math.abs(rise) * .8) * Math.min(1, boat.speed) * dt);
    boat.heel += 62 * cross * dt;
  }
}
