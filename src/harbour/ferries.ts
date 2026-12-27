// Local schedules, not a live timetable. Each boat sails the mapped track
// even when the player is kilometres away, slowing for turns and wharves.
import { bearingTo, clamp, difference, distance, mix, radians, unit, wrap, type Point } from "../sim/math";
import type { RaceState } from "../sim/race";
import { CLEAN_ANGLE, inPathAhead, runDown, wreck, type Pass } from "../sim/wash";
import type { HarbourChart, Service } from "./chart";
import type { Berths } from "./berths";

interface Stop extends Point { along: number; heading: number; speed: number; time: number }
interface Position extends Point { speed: number; heading: number }

const ease = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const INITIAL = { x: 0, z: 0, heading: 0, speed: 0 };
const ACCELERATION = .52;
/** Freshwater class, measured from amidships to a working end and to the waterline edge. */
export const MANLY = { stern: 35.2, beam: 6.25 };

/** A mapped stop lies on the passenger landing. Keep enough room around
 * the actual hull for a stern to swing clear as the ferry turns away.
 * Use a shore normal when available, then search both ends of a wharf. */
function safeBerth(chart: HarbourChart, berths: Berths, x: number, z: number, room: number) {
  const gap = (px: number, pz: number) => Math.min(chart.distance(px, pz), berths.pierClearance(px, pz));
  const clearance = gap(x, z);
  if (clearance >= room) return { x, z };
  const normal = Math.atan2(gap(x + 2, z) - gap(x - 2, z), gap(x, z + 2) - gap(x, z - 2));
  for (let r = room - clearance + .2; r < 66; r += 1.8) {
    for (let i = 0; i < 24; i++) {
      const a = normal + Math.ceil(i * .5) * (i % 2 ? 1 : -1) * Math.PI / 12;
      const px = x + r * Math.sin(a), pz = z + r * Math.cos(a);
      if (gap(px, pz) >= room) return { x: px, z: pz };
    }
  }
  return { x, z };
}

export class FerryRun {
  readonly track: Stop[] = [];
  readonly period: number;
  constructor(chart: HarbourChart, berths: Berths, service: Service,
      public readonly stern: number, public readonly beam: number, cruise: number, period: number) {
    const line: (Point & { along: number })[] = [], stops: number[] = [];
    const { points } = service;
    let length = 0;
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i], z = points[i + 1], prev = line.at(-1);
      if (prev) length += distance(x, z, prev);
      line.push({ x, z, along: length });
      if (x === service.stops[stops.length * 2] && z === service.stops[stops.length * 2 + 1]) stops.push(length);
    }
    const at = (s: number) => {
      let lo = 0, hi = line.length - 1;
      while (hi > lo + 1) {
        const mid = (lo + hi) >> 1;
        if (line[mid].along < s) lo = mid;
        else hi = mid;
      }
      const a = line[lo], b = line[hi];
      const f = clamp((s - a.along) / Math.max(.001, b.along - a.along), 0, 1);
      return { x: mix(a.x, b.x, f), z: mix(a.z, b.z, f) };
    };
    // Start a little short of the mapped berth node. The node marks the
    // passenger landing, not the centre of the hull.
    const berth = 2 * stern + 7;
    const distances = [berth, ...stops.filter(s => s > berth + 25 && s < length - berth - 25), length - berth];
    const leg = (sign: number) => {
      const stations = sign === 1 ? distances : [...distances].reverse();
      const path: Stop[] = [];
      const room = stern + beam + 2;
      for (let j = 1; j < stations.length; j++) {
        const a = stations[j - 1], b = stations[j];
        const steps = Math.max(2, Math.ceil(Math.abs(b - a) / 9));
        for (let i = j === 1 ? 0 : 1; i <= steps; i++) {
          const along = mix(a, b, i / steps);
          const dock = Math.min(Math.abs(along - a), Math.abs(b - along));
          const p = at(along);
          const span = Math.min(Math.max(22, 1.4 * stern), dock);
          const prev = at(along - span * sign), next = at(along + span * sign);
          const clearance = chart.distance(p.x, p.z);
          // Round a bend inside the channel, keeping to starboard on open reaches.
          const scale = ease((clearance - beam - 4) / 28);
          const side = unit(bearingTo(prev.x, prev.z, next) + 90);
          const offset = ease(dock / 85) * (beam + 6) * scale;
          const x = p.x + side.x * offset + (prev.x + next.x - 2 * p.x) * .28 * scale;
          const z = p.z + side.z * offset + (prev.z + next.z - 2 * p.z) * .28 * scale;
          const position = safeBerth(chart, berths, x, z, room);
          path.push({ ...position, along, heading: 0, time: 0, speed: Math.min(cruise, Math.sqrt(2 * ACCELERATION * dock),
            2.1 + clearance * .14) });
        }
      }
      // Fair each approach after displacing the stops, then remove any
      // redundant waypoints tucked under a wharf. The two directions
      // still come alongside at the same place.
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 1; i < path.length - 1; i++) {
          const a = path[i - 1], p = path[i], b = path[i + 1];
          if (!p.speed || Math.min(chart.distance(p.x, p.z), berths.pierClearance(p.x, p.z)) > room + 25) continue;
          const x = .3 * p.x + .35 * (a.x + b.x), z = .3 * p.z + .35 * (a.z + b.z);
          Object.assign(p, safeBerth(chart, berths, x, z, room));
        }
      }
      for (let i = path.length - 2; i > 0; i--) {
        const a = path[i - 1], p = path[i], b = path[i + 1];
        if (p.speed && (distance(a.x, a.z, p) < 3.8 || distance(b.x, b.z, p) < 3.8)) path.splice(i, 1);
      }
      const sample = (i: number) => path[clamp(i, 0, path.length - 1)];
      for (let i = 0; i < path.length; i++) {
        const p = path[i];
        // A reversing ferry turns during her dwell, never in one frame
        // between a tight pair of approach points.
        const a = sample(i - 1).speed ? sample(i - 2) : sample(i - 1);
        const b = p.speed ? sample(i + (sample(i + 1).speed ? 2 : 1)) : p;
        p.heading = i ? bearingTo(a.x, a.z, b) : bearingTo(p.x, p.z, sample(2));
      }
      // Limit side acceleration in tight bends and brake *before* them.
      for (let i = 0; i < path.length; i++) {
        const turn = Math.abs(radians(difference(sample(i + 1).heading, sample(i - 1).heading)));
        path[i].speed = Math.min(path[i].speed, Math.sqrt(7.5 / Math.max(.001, turn)));
      }
      for (const direction of [1, -1]) {
        for (let i = direction === 1 ? 1 : path.length - 2; i >= 0 && i < path.length; i += direction) {
          const p = path[i], prev = path[i - direction];
          p.speed = Math.min(p.speed, Math.sqrt(prev.speed ** 2 + 2 * ACCELERATION * distance(p.x, p.z, prev)));
        }
      }
      for (const [i, p] of path.entries()) {
        const last = this.track.at(-1);
        if (last) p.time = last.time + (p.speed + last.speed === 0 ? 40 :
          2 * distance(p.x, p.z, last) / (p.speed + last.speed));
        this.track.push(p);
        if (!p.speed && i > 0 && i < path.length - 1) {
          this.track.push({ ...p, heading: bearingTo(p.x, p.z, sample(i + 2)), time: p.time + 24 });
        }
      }
    };
    leg(1);
    leg(-1);
    // All services return to their departure slots over a four-hour
    // cycle. Rescale speed and time together to keep the travelled
    // distances (and the stern wake) exact.
    this.period = period;
    const rate = (this.track.at(-1)!.time + 40) / period;
    for (const stop of this.track) {
      stop.time /= rate;
      stop.speed *= rate;
    }
    this.track.push({ ...this.track[0], time: this.period });
  }

  /** Pure in time, including negative times for wash already on the water. */
  sample(time: number, out: Position) {
    const t = time - this.period * Math.floor(time / this.period);
    let lo = 0, hi = this.track.length - 1;
    while (hi > lo + 1) {
      const mid = (hi + lo) >> 1;
      if (this.track[mid].time <= t) lo = mid;
      else hi = mid;
    }
    const a = this.track[lo], b = this.track[hi];
    const f = (t - a.time) / (b.time - a.time);
    out.speed = mix(a.speed, b.speed, f);
    const u = a.speed + b.speed > 0 ? f * (a.speed + out.speed) / (a.speed + b.speed) : ease(f);
    out.x = mix(a.x, b.x, u);
    out.z = mix(a.z, b.z, u);
    // The Manly ferry leaves bow-last. Turn the small angle between
    // arrival and departure lanes during the stop, then swap working ends.
    const changeEnds = this.stern > 20 && !a.speed && !b.speed;
    out.heading = wrap(a.heading + difference(b.heading + (changeEnds ? 180 : 0), a.heading) * u);
  }
}

export interface WakeStation extends Point {
  width: number; strength: number; foam: number;
}
export const WASH_LIFE = 21;
const SAMPLES = 21;
export class Vessel implements Pass {
  readonly leg = 0;
  readonly stern: number;
  readonly beam: number;
  readonly wake: WakeStation[] = [];
  x = 0; z = 0; speed = 0; heading = 0; age = 0;
  seen = false;
  clean = false;
  private lastHit = -Infinity;
  private readonly emitted = { ...INITIAL };
  readonly #run: FerryRun;
  get run() { return this.#run; }
  constructor(readonly service: Service["id"], readonly kind: Pass["kind"], run: FerryRun, readonly offset: number) {
    this.#run = run;
    this.stern = run.stern;
    this.beam = run.beam;
    for (let i = 0; i <= SAMPLES; i++) this.wake.push({ x: 0, z: 0, width: 0, strength: 0, foam: 0 });
  }

  move(time: number) {
    this.age = time + this.offset;
    this.run.sample(this.age, this);
    if (time > this.lastHit + WASH_LIFE + 5) this.seen = false;
  }

  /** Each section spreads from where the stern actually passed, even
   * after a turn. Emission speed, rather than current throttle, sets it. */
  soundWake() {
    for (let i = 0; i <= SAMPLES; i++) {
      const age = i * WASH_LIFE / SAMPLES;
      const p = this.emitted, v = this.wake[i];
      this.run.sample(this.age - age, p);
      const angle = radians(p.heading);
      v.x = p.x - Math.sin(angle) * this.stern;
      v.z = p.z - Math.cos(angle) * this.stern;
      v.width = this.beam * .65 + age * (.36 * p.speed);
      const way = ease((p.speed - .45) / 5);
      v.strength = way * (1 - ease((age - 3) / (WASH_LIFE - 3))) * (this.stern > 20 ? 1 : .83);
      v.foam = way * (1 - ease(age / 13));
    }
  }

  reward(state: RaceState, time: number, bow: number) {
    if (this.seen) return;
    this.lastHit = time;
    this.seen = true;
    this.clean = bow >= Math.cos(radians(CLEAN_ANGLE));
    state.washFeedback = { clean: this.clean, until: state.boat.time + 3.5 };
    if (this.clean) state.cleanCrossings++;
  }
}

/** Ridges measured inward from the spreading outside edge of the V. */
export const ferrySpacing = (beam: number) => 2.55 + .24 * beam;
export const crestOffset = (inset: number, spacing: number) => inset - clamp(Math.round(inset / spacing), 0, 2) * spacing;
export const crestLevel = (offset: number) => Math.max(0, 1 - Math.abs(offset) / 1.25);

export function wakeContact(vessel: Vessel, at: Point & { heading: number }) {
  const spacing = ferrySpacing(vessel.beam);
  let strength = 0, offset = 0, angle = 0;
  const { wake } = vessel;
  for (let i = 1; i < wake.length; i++) {
    const a = wake[i - 1], b = wake[i];
    if (!a.strength && !b.strength) continue;
    const dx = a.x - b.x, dz = a.z - b.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < .01) continue;
    const x = at.x - b.x, z = at.z - b.z;
    const f = (x * dx + z * dz) / len2;
    if (f < 0 || f > 1) continue;
    const len = Math.sqrt(len2), across = (x * dz - z * dx) / len;
    const off = crestOffset(mix(b.width, a.width, f) - Math.abs(across), spacing);
    const height = crestLevel(off) * mix(b.strength, a.strength, f);
    if (height <= strength) continue;
    strength = height;
    offset = off;
    angle = Math.atan2(dx, dz) + Math.sign(across) * Math.atan2(len, b.width - a.width);
  }
  if (!strength) return null;
  const relative = angle - radians(at.heading);
  return { strength, offset, beam: Math.sin(relative), bow: -Math.cos(relative) };
}

const services: Record<Service["id"], [number, number, number, number]> = {
  // Hull count, nominal m/s, round trip and departure phase in seconds.
  // Departure offsets keep the shared wharves and fairways clear for the
  // entire repeating cycle. Recheck separation after changing a track.
  F1: [3, 8.1, 2880, 52], F2: [1, 7.2, 1200, 1118], F3: [4, 9.4, 7200, 926], F4: [1, 5.7, 1800, 319],
  F5: [1, 6.8, 1200, 532], F6: [1, 7.4, 1440, 737], F7: [1, 7.6, 1200, 85], F8: [2, 7.1, 2400, 953],
  F9: [2, 9, 2400, 557], CCLC: [1, 5.8, 2400, 1530],
};

export function harbourFleet(chart: HarbourChart, berths: Berths) {
  const fleet: Vessel[] = [];
  for (const route of chart.data.routes) {
    const [count, speed, period, phase] = services[route.id];
    const manly = route.id === "F1";
    const run = new FerryRun(chart, berths, route, manly ? MANLY.stern : 9.5, manly ? MANLY.beam : 2.9, speed, period);
    for (let i = 0; i < count; i++) fleet.push(new Vessel(route.id, "RiverCat", run, run.period * i / count + phase));
  }
  return fleet;
}

export function moveFerries(state: RaceState, fleet: Vessel[], time: number, dt: number) {
  const { boat } = state;
  boat.trimPitch = 0;
  // A fast ferry's last ridges can still reach the visible water when
  // she is more than 250 m ahead of the dinghy.
  let closest = 370;
  state.pass = null;
  for (const vessel of fleet) {
    vessel.move(time);
    const d = distance(boat.x, boat.z, vessel);
    if (d > 370) continue;
    // Share the most relevant engine with the directional audio mixer.
    const score = inPathAhead(vessel, boat) ? d * .15 : d;
    if (score < closest) { closest = score; state.pass = vessel; }
    vessel.soundWake();
    if (boat.wreck || boat.recover > 0) continue;
    if (state.wrecks && runDown(vessel, boat)) {
      wreck(state, boat, vessel);
      continue;
    }
    const hit = wakeContact(vessel, boat);
    if (!hit) continue;
    const { strength, offset, beam, bow } = hit;
    const pulse = Math.sin(offset * Math.PI / 1.25);
    boat.trimPitch += 8 * bow * strength * pulse;
    boat.heel += 82 * beam * pulse * strength * dt;
    boat.speed -= Math.max(0, boat.speed - .16) * strength * (.07 + .82 * beam ** 2) * dt;
    if (strength > .5) vessel.reward(state, time, bow);
  }
}
