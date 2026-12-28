import { expect, test } from "vitest";
import { mixRace, snapshot } from "../src/audio/mix";
import { applyEvent, createRace, LIVE_PHYSICS, stepRace } from "../src/sim/race";

function outing() {
  const state = createRace({ assistance: "fun", freeWind: 9 });
  const { boat, highlights } = state;
  const sample = (side: "port" | "starboard", angle: number, ticks = 12) => {
    state.tick += ticks;
    Object.assign(boat, { tack: side, heading: boat.from + (side === "port" ? angle : -angle),
      speed: 2, trimState: "drawing", steer: 0, heel: 4 });
    highlights!.observe(state, true);
  };
  sample("port", 55);
  return { state, sample, stats: highlights!.tacks };
}

test("clean tacks build a run and ring once each, even inside the cheer cooldown", () => {
  const { state, sample, stats } = outing();
  const before = snapshot(state);
  sample("starboard", 15);
  sample("starboard", 55);
  const first = mixRace(state, before, []);
  const chimes = (mix: typeof first) => mix.cues.filter(c => c.name === "star-chime");
  expect(chimes(first)).toHaveLength(1);
  sample("starboard", 58);
  expect(chimes(mixRace(state, first.next, []))).toHaveLength(0);
  sample("port", 15);
  sample("port", 55);
  expect(stats.streak).toBe(2);
  expect(chimes(mixRace(state, first.next, []))[0].strength).toBeGreaterThan(chimes(first)[0].strength);
});

test("a gybe earns nothing, a slow recovery breaks the run and capsizing clears a pending tack", () => {
  const { state, sample, stats } = outing();
  sample("starboard", 55);
  sample("port", 155);
  sample("port", 55);
  expect(stats.total).toBe(1);
  sample("starboard", 15);
  sample("starboard", 55, 360);
  expect(stats.streak).toBe(0);
  sample("port", 15);
  state.boat.recover = 1;
  sample("port", 20);
  state.boat.recover = 0;
  sample("port", 55);
  expect(stats.total).toBe(1);
  expect(stats.best).toBe(1);
});

test("a penalty between samples cancels praise and the run, keeping the best", () => {
  const { state, stats, sample } = outing();
  sample("starboard", 55);
  state.tick++;
  state.sailors[0].penalty = { degrees: 0, direction: 0, cleared: false };
  state.highlights!.observe(state);
  expect(stats.streak).toBe(0);
  expect(stats.best).toBe(1);
  expect(state.highlights!.tackUntil).toBe(0);
});

test("two Free sail tacks earn a run without changing the boat's motion", () => {
  function sail(rewards: boolean) {
    const race = createRace({ assistance: "fun", physics: LIVE_PHYSICS, freeWind: 12 });
    if (!rewards) race.highlights = undefined;
    for (let tick = 0; tick < 960; tick++) {
      if (tick === 120 || tick === 310 || tick === 540 || tick === 712) {
        const key = tick < 540 ? "ArrowLeft" : "ArrowRight";
        if (tick === 120 || tick === 540) applyEvent(race, { type: "down", key, tick });
        else applyEvent(race, { type: "up", key, tick });
      }
      stepRace(race);
    }
    return race;
  }
  const state = sail(true);
  expect(state.highlights!.tacks.streak).toBe(2);
  expect(state.boat).toEqual(sail(false).boat);
});
