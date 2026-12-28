import { expect, test } from "vitest";
import { mixRace, snapshot } from "../src/audio/mix";
import { earned } from "../src/clubhouse/season";
import { chart, outing as harbour } from "./fixtures/harbour";
import { difference } from "../src/sim/math";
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

test.each([0, 360])("falling back after %i stalled ticks ends a run without rewarding the return", stall => {
  const { sample, stats } = outing();
  sample("starboard", 55);
  sample("port", 15);
  if (stall) sample("port", 15, stall);
  sample("starboard", 12);
  sample("starboard", 55);
  expect(stats.total).toBe(1);
  expect(stats.streak).toBe(0);
});

test("a stall head to wind before she comes through ends the run", () => {
  const { sample, stats } = outing();
  sample("starboard", 15);
  sample("starboard", 55);
  expect(stats.streak).toBe(1);
  sample("starboard", 5);
  sample("starboard", 5, 300);
  sample("port", 12);
  sample("port", 55);
  expect(stats.total).toBe(1);
  expect(stats.streak).toBe(0);
  sample("starboard", 15);
  sample("starboard", 55);
  expect(stats.streak).toBe(1);
});

test("a short luff that never comes through is neither a tack nor the end of a run", () => {
  const { sample, stats } = outing();
  sample("starboard", 15);
  sample("starboard", 55);
  sample("starboard", 20);
  sample("starboard", 55);
  expect(stats.total).toBe(1);
  // The time spent luffing earlier doesn't count against the next tack.
  sample("starboard", 55, 600);
  sample("port", 15);
  sample("port", 55);
  expect(stats.streak).toBe(2);
});

test.each(["port", "starboard"] as const)("swinging to and fro head to wind on %s is still a stall", side => {
  const { sample, stats } = outing();
  const other = side === "port" ? "starboard" : "port";
  if (side === "starboard") {
    sample("starboard", 15);
    sample("starboard", 55);
  }
  const before = stats.total;
  for (let i = 0; i < 5; i++) {
    sample(side, 22, 60);
    sample(side, 4, 60);
  }
  sample(other, 15);
  sample(other, 55);
  expect(stats.total).toBe(before);
  expect(stats.streak).toBe(0);
});

test("a slow tack that never stops turning counts, and touching the wind again as she gathers way doesn't end it", () => {
  const { sample, stats } = outing();
  for (const angle of [40, 27, 14, 1]) sample("port", angle, 72);
  for (const angle of [12, 25, 38]) sample("starboard", angle, 72);
  sample("starboard", 50);
  sample("starboard", 44);
  sample("starboard", 55);
  expect(stats.streak).toBe(1);
});

test("a recall or a wreck cancels a run", () => {
  for (const spoil of ["recall", "wreck"] as const) {
    const { state, sample, stats } = outing();
    sample("starboard", 15);
    sample("starboard", 55);
    if (spoil === "recall") state.sailors[0].recalled = true;
    else state.boat.wreck = { tick: state.tick } as never;
    sample("port", 15);
    expect(stats.streak).toBe(0);
    expect(stats.best).toBe(1);
  }
});

test("another cheer is held back only while a tack is being praised", () => {
  const { state, sample } = outing();
  sample("starboard", 15);
  sample("starboard", 55);
  const gust = () => {
    state.tick += 12;
    state.boat.wind = state.wind.speed * 1.3;
    state.highlights!.caughtGust = false;
    state.highlights!.observe(state);
    return state.highlights!.cheer;
  };
  expect(gust()).toBe("");
  state.tick += 120;
  expect(gust()).toContain("gust");
});

// The course the game itself asks for on a beat is 54 degrees off the wind (navigator.ts). Hold it through four tacks.
test.each([7, 9, 11, 13.2])("tacking up a beat at 54 degrees in %f knots earns every tack", freeWind => {
  const race = createRace({ assistance: "fun", physics: LIVE_PHYSICS, freeWind });
  let side = 1, held = "";
  for (let tick = 0; tick < 4500; tick++) {
    if (tick && tick % 900 === 0) side = -side;
    const off = side * 54 - difference(race.boat.heading, race.boat.from);
    const key = off > 2 ? "ArrowRight" : off < -2 ? "ArrowLeft" : "";
    if (key !== held) {
      if (held) applyEvent(race, { type: "up", key: held as "ArrowLeft", tick: race.tick });
      if (key) applyEvent(race, { type: "down", key: key as "ArrowLeft", tick: race.tick });
      held = key;
    }
    stepRace(race);
  }
  expect(race.highlights!.tacks.total).toBe(4);
  expect(race.highlights!.tacks.streak).toBe(4);
});

// A touch tiller or a stick can ask for part of the rudder, which takes her round slowly.
test("a tack with the tiller held part way over is as clean as a quick one", () => {
  const race = createRace({ assistance: "fun", physics: LIVE_PHYSICS, freeWind: 9 });
  let held: "ArrowLeft" | "ArrowRight" | undefined;
  for (let tick = 0; tick < 1800; tick++) {
    const most = tick < 900 ? 1 : .6;
    const off = (tick < 900 ? 60 : -70) - difference(race.boat.heading, race.boat.from);
    const more = Math.max(-most, Math.min(most, off / 25)) - race.boat.steer;
    const key = more > .04 ? "ArrowRight" : more < -.04 ? "ArrowLeft" : undefined;
    if (key !== held) {
      if (held) applyEvent(race, { type: "up", key: held, tick: race.tick, analogue: true });
      if (key) applyEvent(race, { type: "down", key, tick: race.tick, analogue: true });
      held = key;
    }
    stepRace(race);
  }
  expect(race.highlights!.tacks.streak).toBe(1);
});

test("a shore turn on a sample tick cannot start or extend a run", () => {
  const { state, boat } = harbour();
  let x = 4113;
  while (x < 4563 && chart.distance(x, -2212) > 2.6) x += .04;
  Object.assign(boat, { x, z: -2212, heading: 90, speed: 2 });
  state.tick = 11;
  const stats = state.highlights!.tacks;
  stats.streak = 2;
  stepRace(state);
  expect(boat.heading).not.toBe(90);
  expect(stats.streak).toBe(0);
  boat.tack = boat.tack === "port" ? "starboard" : "port";
  Object.assign(boat, { speed: 2, trimState: "drawing", steer: 0, heel: 4 });
  expect(stats.sample(boat, 24, 55)).toBe(false);
});

test("course rescue cancels a run", () => {
  const state = createRace({ assistance: "fun" });
  state.countdown = 0;
  state.boat.x += 10000;
  state.highlights!.tacks.streak = 2;
  stepRace(state);
  expect(state.highlights!.tacks.streak).toBe(0);
});

test("only a club race awards the saved tack badge", () => {
  for (const startMode of ["learn", "club"] as const) {
    const state = createRace({ assistance: "fun", startMode });
    state.mode = "finished";
    state.boat.finishTime = 120;
    state.highlights!.tacks.total = 1;
    expect(earned(state).includes("tack")).toBe(startMode === "club");
  }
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
