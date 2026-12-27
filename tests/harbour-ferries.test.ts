import { expect, test } from "vitest";
import { mixRace, snapshot } from "../src/audio/mix";
import { moveFerries, wakeContact, type Vessel } from "../src/harbour/ferries";
import { BREEZES } from "../src/harbour/weather";
import { createFerryWash } from "../src/render/water/ferry-wake";
import { bearingTo, difference, distance, radians, unit, wrap } from "../src/sim/math";
import { stepRace, TICK, TICK_RATE } from "../src/sim/race";
import { inPathAhead, runDown, wreckDuration } from "../src/sim/wash";
import { chart, outing } from "./fixtures/harbour";

// Separating axes of both hulls. Positive means that at least one edge of
// a rectangle has clear water between it and the other ferry.
function gap(a: Vessel, b: Vessel) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const relative = radians(a.heading - b.heading);
  const s = Math.abs(Math.sin(relative)), c = Math.abs(Math.cos(relative));
  const separation = (p: Vessel, q: Vessel) => {
    const f = unit(p.heading);
    return Math.max(Math.abs(dx * f.x + dz * f.z) - p.stern - q.stern * c - q.beam * s,
      Math.abs(dx * f.z - dz * f.x) - p.beam - q.beam * c - q.stern * s);
  };
  return Math.max(separation(a, b), separation(b, a));
}

test("the complete repeating timetable clears the coast, piers, moorings and other ferries",
  { timeout: 60000 }, () => {
    for (const { from } of BREEZES) {
      const { voyage } = outing(from), fleet = voyage.vessels;
      expect(fleet).toHaveLength(17);
      expect(new Set(fleet.map(f => f.service)).size).toBe(10);
      expect(fleet.filter(f => f.service === "F1")).toHaveLength(3);
      const cycle = 4 * 3600;
      for (const v of fleet) {
        expect(cycle % v.run.period).toBe(0);
        expect(v.run.track.some(p => p.speed === 0)).toBe(true);
        expect(v.run.track.every(p => p.speed >= 0 && p.speed < 11)).toBe(true);
      }
      let nearest = Infinity, clearance = Infinity, firstPass = Infinity;
      for (let t = 0; t < cycle; t += .5) {
        voyage.berths.time = t;
        for (let i = 0; i < fleet.length; i++) {
          const v = fleet[i];
          v.move(t);
          if (t < 85) firstPass = Math.min(firstPass, distance(-76, 112, v));
          // One complete return trip of each service covers both lanes.
          if (t < v.run.period && fleet[i - 1]?.run !== v.run) {
            const d = unit(v.heading);
            for (let k = -2; k <= 2; k++) {
              const x = v.x + .5 * k * d.x * v.stern, z = v.z + .5 * k * d.z * v.stern;
              clearance = Math.min(clearance, Math.min(chart.distance(x, z),
                chart.entrance(x, z), voyage.berths.clearance(x, z)) - v.beam);
            }
          }
          for (let j = 0; j < i; j++) {
            const other = fleet[j];
            if (Math.abs(v.x - other.x) < 96 && Math.abs(v.z - other.z) < 96)
              nearest = Math.min(nearest, gap(v, other));
          }
        }
      }
      expect(firstPass).toBeLessThan(20);
      expect(clearance).toBeGreaterThan(0);
      expect(nearest).toBeGreaterThan(5);
    }
  });

test("the wake stays on the stern's old course, lifts the rendered water and slows a beam-on dinghy", () => {
  const { state, voyage, boat } = outing();
  const v = voyage.vessels.find(b => b.service === "F7")!;
  const time = 1148;
  v.move(time);
  v.soundWake();
  const old = { x: 0, z: 0, speed: 0, heading: 0 };
  v.run.sample(v.age - 7, old);
  const d = unit(old.heading), a = v.wake[7], b = v.wake[8];
  expect(Math.abs(difference(old.heading, v.heading))).toBeGreaterThan(50);
  expect(a.x).toBeCloseTo(old.x - v.stern * d.x);
  expect(a.z).toBeCloseTo(old.z - v.stern * d.z);
  const along = bearingTo(b.x, b.z, a), axis = unit(along);
  const halfWidth = (a.width + b.width) / 2;
  const p = { x: (a.x + b.x) / 2 + halfWidth * axis.z, z: (a.z + b.z) / 2 - halfWidth * axis.x };
  // Face the wave and then run parallel to it at the very same point.
  const normal = along + Math.atan2(distance(a.x, a.z, b), b.width - a.width) * 180 / Math.PI;
  const head = wrap(normal + 180), beam = wrap(normal + 90);
  const hit = wakeContact(v, { ...p, heading: head })!;
  expect(hit.strength).toBeGreaterThan(.42);
  expect(hit.bow).toBeCloseTo(1);
  for (const quality of ["high", "low"] as const) {
    const wash = createFerryWash(quality);
    wash.update([v], p, time);
    expect(wash.sample(p.x, p.z)).toBeGreaterThan(.2);
    wash.update(undefined, p, time + TICK);
    expect(wash.sample(p.x, p.z)).toBe(0);
    wash.texture.dispose();
  }
  const cross = (heading: number) => {
    Object.assign(boat, p, { heading, speed: 2 });
    moveFerries(state, [v], time, TICK);
    expect(boat.wreck).toBeUndefined();
    return boat.speed;
  };
  expect(cross(head)).toBeGreaterThan(cross(beam));
});

test("the rescue keeps its position while a ferry is overhead and releases after the stern clears", () => {
  const { state, voyage, boat } = outing(30);
  const ferry = voyage.vessels[1];
  Object.assign(boat, { x: ferry.x, z: ferry.z, heading: ferry.heading, speed: 0 });
  const at = { x: boat.x, z: boat.z };
  expect(runDown(ferry, boat)).toBe(true);
  expect(voyage.right(boat)).toBe(false);
  expect(boat).toMatchObject(at);
  // The wreck itself rolls the log over. The mixer must hear it just
  // once, even though the visible log gets shorter on this step.
  for (let i = 0; i < 64; i++) state.log.push({ tick: 0, text: "Tack" });
  const before = snapshot(state);
  stepRace(state);
  expect(state.log.length).toBeLessThan(64);
  const audio = mixRace(state, before, []);
  expect(audio.cues.filter(c => c.name === "wreck-crash")).toHaveLength(1);
  expect(mixRace(state, audio.next, []).cues.some(c => c.name === "wreck-crash")).toBe(false);
  expect(boat.wreck?.kind).toBe("RiverCat");
  const minimum = wreckDuration(boat) * TICK_RATE;
  let moved = 0;
  for (let i = 0; i < 30 * TICK_RATE && boat.wreck; i++) {
    const { x, z } = boat;
    stepRace(state);
    moved = Math.max(moved, distance(x, z, boat));
  }
  expect(moved).toBeLessThan(.11);
  expect(state.tick).toBeGreaterThanOrEqual(minimum);
  expect(state.mode).toBe("sailing");
  expect(boat.wreck).toBeUndefined();
  expect(boat.finished).toBe(false);
  expect(distance(at.x, at.z, boat)).toBeLessThan(10);
  expect(voyage.metres).toBe(0);
  expect(voyage.vessels.some(v => runDown(v, boat))).toBe(false);
});

test("a ferry warns in time to turn and cross her lane, including on reciprocal courses", () => {
  const { voyage } = outing();
  for (const service of ["F1", "F3"]) {
    const ferry = voyage.vessels.find(v => v.service === service)!;
    Object.assign(ferry, { x: 0, z: 0, speed: 8, heading: 0 });
    const closing = 10, seconds = service === "F1" ? 11 : 8;
    const at = { x: 0, z: ferry.stern + seconds * closing, speed: 2, heading: 180 };
    expect(inPathAhead(ferry, at)).toBe(true);
    expect(inPathAhead(ferry, { ...at, heading: 0 })).toBe(false);
    expect(inPathAhead(ferry, { ...at, z: 0 })).toBe(false);
    const crossing = { x: -14, z: ferry.stern + 56, speed: 2, heading: 90 };
    expect(inPathAhead(ferry, crossing)).toBe(true);
    expect(inPathAhead(ferry, { ...crossing, heading: 270 })).toBe(false);
    ferry.speed = 0;
    expect(inPathAhead(ferry, { ...at, z: ferry.stern + 3 })).toBe(false);
  }
});

test("an idle berth emits no new wash and a crossing can score only once", () => {
  const { state, voyage } = outing();
  const v = voyage.vessels[0];
  const t = v.run.track.at(-2)!.time + 27 - v.offset;
  v.move(t);
  v.soundWake();
  expect(v.wake.every(station => station.strength === 0)).toBe(true);
  v.reward(state, t, 1);
  v.reward(state, t + 3, 1);
  expect(state.cleanCrossings).toBe(1);
  v.move(t + 31);
  expect(v.seen).toBe(false);
  v.reward(state, t + 31, 1);
  expect(state.cleanCrossings).toBe(2);
});
