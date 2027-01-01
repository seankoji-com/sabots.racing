import { expect, it, vi } from "vitest";
import { WarningDucker } from "../src/audio/engine";
import { bowContact } from "../src/render/water/encounter";
import { createSlaps } from "../src/render/water/slap";
import { createRace, stepRace, TICK } from "../src/sim/race";

it("throws one fan at the bow on contact, then leaves fading foam behind", () => {
  const race = createRace();
  const boat = race.boat, rival = race.rivals[0];
  Object.assign(boat, { x: 24, z: 5, heading: 90, speed: 2.4 });
  Object.assign(rival, { x: 26.3, z: 5, heading: 270, speed: 2 });
  stepRace(race);
  const water = createSlaps(() => 0);
  const draw = (tick: number, dt = TICK) => water.update([boat, rival], 24, -5, tick * TICK, dt, tick * TICK);
  expect(draw(0.8)).toHaveLength(0);
  expect(draw(1, 0)).toHaveLength(0);
  const hits = draw(1);
  expect(hits).toHaveLength(1);
  expect(hits[0].impact).toBe(true);
  expect(hits[0].x).toBeCloseTo(boat.x + 1.2);
  expect(hits[0].strength).toBe(1);
  const sea = { time: 0, heightAt: () => 0 };
  const previous = bowContact(boat, sea, undefined).waterline;
  expect(bowContact(boat, { ...sea, time: TICK, slaps: hits }, previous).strength).toBe(0);
  const patch = water.patches[0];
  expect(patch.y).toBeCloseTo(-hits[0].z);
  const x = patch.x;
  boat.x += 1;
  expect(draw(2)).toHaveLength(0);
  expect(patch.x).toBe(x);
  expect(patch.z).toBeGreaterThan(0);
  expect(patch.z).toBeLessThan(1);
  draw(150);
  expect(patch.z).toBe(0);
});

it("ignores old impacts on seek and places a fresh scrape on the struck rail", () => {
  const { boat } = createRace();
  const water = createSlaps(() => 0);
  boat.heading = 0;
  boat.impact = { tick: 1, normal: { x: -1, z: 0 }, strength: 0.38, buoy: 0 };
  const draw = (tick: number) => water.update([boat], boat.x, -boat.z, tick * TICK, TICK, tick * TICK);
  expect(draw(60)).toHaveLength(0);
  boat.x += 5;
  boat.impact.tick = 61;
  expect(draw(62)).toMatchObject([{ x: boat.x - 0.6, z: boat.z, strength: 0.38 }]);
  expect(water.patches[0].z).toBe(0.38);
});

it("keeps nearby warnings clear through overlaps and releases the mix on reset", () => {
  const gain = { cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() };
  const duck = new WarningDucker(gain as unknown as AudioParam);
  duck.hear({ name: "rowers-shout", strength: 0.4, tick: 1 }, 0);
  duck.hear({ name: "hull-slap", strength: 1, tick: 1 }, 0);
  expect(gain.setTargetAtTime).not.toHaveBeenCalled();
  duck.hear({ name: "speedboat-horn", strength: 1, tick: 2 }, 1);
  expect(gain.setTargetAtTime.mock.calls).toEqual([[0.56, 1, 0.025], [1, 1.56, 0.16]]);
  duck.hear({ name: "rivercat-horn", strength: 1, tick: 3 }, 1.2);
  duck.hear({ name: "rowers-shout", strength: 1, tick: 4 }, 1.3);
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 3.5, 0.16);
  duck.reset(1.4);
  expect(gain.cancelScheduledValues).toHaveBeenLastCalledWith(1.4);
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 1.4, 0.036);
});
