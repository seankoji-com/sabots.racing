// A learner who does only what the screen says must get round the buoys, and back to one she has missed.
import { describe, expect, it } from "vitest";
import { gybing, trimBand } from "../src/coach/manoeuvre";
import { coachingTip, countdownText } from "../src/hud";
import { courseMark, finishLine, headingTo, missedMark, nearMark, sprintCourse } from "../src/sim/boat";
import { difference } from "../src/sim/math";
import { courseCue, navigate, sailorGuide } from "../src/sim/navigator";
import { applyEvent, createRace, LIVE_PHYSICS, stepRace, type Assistance, type Key, type RaceState } from "../src/sim/race";

/** How the learner steers: seconds a key is held at a time and then let go (0 holds it until the cue changes). */
type Hand = { push: number; rest: number };
/** Seconds before she acts on what she sees. */
const LAG = 0.35;

const start = (assistance: Assistance) =>
  createRace({ assistance, course: sprintCourse(1), physics: LIVE_PHYSICS, freshApproach: true });

/** Sails by the cue alone until `done` or `seconds` are up. Returns the seconds taken, or Infinity. */
function obey(state: RaceState, { push, rest }: Hand, seconds: number, done: () => boolean) {
  const from = state.tick, seen: number[] = [];
  let helm: Key | null = null, sheet: Key | null = null, next = state.tick;
  const press = (was: Key | null, key: Key | null) => {
    if (was === key) return key;
    if (was) applyEvent(state, { tick: state.tick, type: "up", key: was });
    if (key) applyEvent(state, { tick: state.tick, type: "down", key });
    return key;
  };
  while (state.mode === "sailing" && !done() && state.tick - from < seconds * 60) {
    const tip = state.countdown > 0 ? coachingTip(state) : "";
    seen.push(state.countdown > 0 ? /Hold →|Steer right/.test(tip) ? 1 : /Hold ←|Steer left/.test(tip) ? -1 : 0 : courseCue(state).turn);
    if (state.tick >= next) {
      if (helm && push) { helm = press(helm, null); next = state.tick + rest * 60; }
      else {
        const turn = seen[Math.max(0, seen.length - 1 - LAG * 60)];
        helm = press(helm, turn ? turn < 0 ? "ArrowLeft" : "ArrowRight" : null);
        next = state.tick + (turn && push ? push : 0.25) * 60;
      }
    }
    if (state.assistance !== "fun" && state.tick % 12 === 0) {
      const band = trimBand(state);
      sheet = press(sheet, state.boat.sheet > band.end ? "ArrowUp" : state.boat.sheet < band.start ? "ArrowDown" : null);
    }
    stepRace(state);
  }
  return done() ? (state.tick - from) / 60 : Infinity;
}

/** Racing on `leg`, just past its mark on the wrong side. Placed relative to the mark, as fromMark measures it. */
function justMissed(assistance: Assistance, leg: number, ahead: number, abeam: number, swing = 0) {
  const state = start(assistance);
  while (state.countdown > 0) stepRace(state);
  const { boat } = state;
  Object.assign(boat, { phase: 1, leg, roundStep: 0, speed: 1.6, steer: 0 });
  const mark = courseMark(boat);
  Object.assign(boat, nearMark(mark, ahead, abeam), { heading: (headingTo(mark) + swing + 360) % 360 });
  boat.tack = difference(boat.heading, boat.from) > 0 ? "port" : "starboard";
  boat.markAngle = Math.atan2(abeam, ahead) - 2 * Math.PI;
  state.sailors[0].recalled = false;
  state.announcementTime = 0;
  // The rest of the fleet is well out of the way.
  for (const rival of state.rivals) rival.x += 500;
  stepRace(state);
  return state;
}

describe("a learner who follows the cue", () => {
  it.each<[string, Assistance, Hand]>([
    ["Easy, holding each turn", "fun", { push: 0, rest: 0 }],
    ["Easy, in short pushes", "fun", { push: 0.5, rest: 0.8 }],
    ["Normal, holding each turn", "club", { push: 0, rest: 0 }],
    ["Normal, in short pushes", "club", { push: 0.5, rest: 0.8 }],
    ["Normal, in pushes", "club", { push: 0.7, rest: 0.4 }],
  ])("finishes a one-lap sprint: %s", (_, level, hand) => {
    const state = start(level);
    // Before the navigator, a learner could circle the first buoy until she gave up.
    expect(obey(state, hand, 170, () => state.boat.finished)).toBeLessThan(170);
  }, 30_000);

  it.each([0, 1, 2])("gets back round buoy %i + 1 after missing it", leg => {
    for (const level of ["fun", "club"] as const) for (const [ahead, abeam] of [[3, 3], [10, 8]]) for (const swing of [-40, 40]) {
      const state = justMissed(level, leg, ahead, abeam, swing);
      expect(obey(state, { push: 0, rest: 0 }, 70, () => state.boat.leg > leg), `${level} ${ahead} ${abeam} ${swing}`).toBeLessThan(70);
    }
  }, 30_000);
});

/** The way a line tells the sailor to turn: −1 left, 1 right, 0 for a line that does not say. */
const says = (line: string) => /Hold →|to starboard round|turning to starboard/.test(line) ? 1 : /Hold ←|turning to port/.test(line) ? -1 : 0;

describe("the message and the cue", () => {
  it("never ask for opposite turns, all the way round a race and back to a missed buoy", () => {
    for (const level of ["fun", "club", "expert"] as const) {
      for (const state of [start(level), justMissed(level, 0, 3, 3), justMissed(level, 2, 10, 8, 40)]) {
        obey(state, { push: 0, rest: 0 }, 130, () => {
          if (state.countdown <= 0 && !state.boat.finished) {
            const asked = says(coachingTip(state)), { turn } = courseCue(state);
            if (asked && turn && asked !== turn) throw new Error(`${level} ${state.tick}: "${coachingTip(state)}", cue ${turn}`);
          }
          return state.boat.finished;
        });
      }
    }
  }, 30_000);

  it("warn her to sheet in before a turn back to a buoy that would gybe her", () => {
    const state = justMissed("club", 2, 10, 8);
    const { boat } = state;
    Object.assign(boat, { heading: (boat.from + 177) % 360, tack: "port", sheet: 1, steer: 0 });
    boat.boom = Math.abs(boat.boom);
    stepRace(state);
    expect(courseCue(state).turn).toBe(1);
    expect(coachingTip(state)).toContain("sheet in first");
    // Nor does an announcement hide it: touching the buoy says its own words for a while.
    state.announcement = "Keep clear of the mark and round it again.";
    state.announcementTime = 2;
    expect(coachingTip(state)).toContain("sheet in first");
    state.announcementTime = 0;
    // With the sheet in there is nothing to warn of, and the way back is said again.
    boat.sheet = 0.4;
    expect(coachingTip(state)).toContain("buoy 3");
  });
});

it("does not go on asking for a turn to starboard once she is gybing the other way", () => {
  const state = justMissed("club", 2, -5, -3);
  const { boat } = state;
  Object.assign(boat, { heading: (boat.from - 165 + 360) % 360, tack: "starboard", steer: -0.8, sheet: 0.5, markMissedTime: undefined, wrongSide: false });
  boat.boom = -Math.abs(boat.boom);
  state.announcement = "Turn to starboard round the mark.";
  state.announcementTime = 2;
  expect(gybing(state)).not.toBeNull();
  expect(coachingTip(state)).toContain("Gybing!");
});

describe("the cue", () => {
  it("keeps to one way round when her course lies dead astern, however she wobbles", () => {
    const state = justMissed("club", 1, 8, 5);
    const { boat } = state;
    const astern = courseCue(state).target + 180;
    const turns = new Set<number>();
    for (const wobble of [0, 4, -4, 7, -7, 2]) {
      boat.heading = (astern + wobble + 360) % 360;
      boat.steer = 0;
      stepRace(state);
      turns.add(courseCue(state).turn);
    }
    expect(turns.size).toBe(1);
    expect(turns.has(0)).toBe(false);
  });

  it("asks for a tack all the way through it, rudder or none", () => {
    const state = start("club");
    while (state.countdown > 0) stepRace(state);
    const { boat } = state;
    // On port tack, with the mark laid on the other one.
    Object.assign(boat, { phase: 1, leg: 0, heading: boat.from + 60, tack: "port", speed: 1.8 });
    const mark = courseMark(boat);
    Object.assign(boat, nearMark(mark, 0, 0));
    boat.x += 30 * Math.sin((boat.from + 105) * Math.PI / 180);
    boat.z += 30 * Math.cos((boat.from + 105) * Math.PI / 180);
    state.sailors[0].recalled = false;
    state.nav = undefined;
    for (const rival of state.rivals) rival.x += 500;
    for (const off of [60, 40, 15, 3, -10, -35]) {
      for (const steer of [-1, 0]) {
        // (The miss itself is said first; here that has been read.)
        Object.assign(boat, { heading: (boat.from + off + 360) % 360, steer, wrongSide: false });
        const cue = courseCue(state);
        expect(cue.turn, `${off} degrees off, rudder ${steer}`).toBe(-1);
        if (off > 0) expect(cue.tack).toBe(true);
        state.announcementTime = 0;
        expect(coachingTip(state)).toContain("Hold ←");
      }
      stepRace(state);
    }
  });

  it("asks for no turn when she is already sailing at the open finish line, close to the wind as she may be", () => {
    const state = start("expert");
    while (state.countdown > 0) stepRace(state);
    const { boat } = state;
    Object.assign(boat, { phase: 2, leg: 3, speed: 1.6, steer: 0 });
    const { centre, heading } = finishLine(boat.course);
    let tried = 0;
    for (const off of [44, 50, -44, -50]) for (const metres of [4, 9, 11]) {
      const way = boat.from + off;
      // Only from the side of the line she finishes from.
      if (Math.abs(difference(way, heading)) > 60) continue;
      Object.assign(boat, { heading: (way + 360) % 360, tack: off > 0 ? "port" : "starboard",
        x: centre.x - metres * Math.sin(way * Math.PI / 180), z: centre.z - metres * Math.cos(way * Math.PI / 180) });
      for (const side of [-1, 1] as const) {
        state.nav = { leg: 203, side, settled: true, turning: 0 };
        expect(courseCue(state).turn, `${off} degrees off, ${metres} m`).toBe(0);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(5);
  });

  it("goes along with a sailor who tacks of her own accord on a beat", () => {
    const state = start("club");
    obey(state, { push: 0, rest: 0 }, 60, () => state.boat.phase === 1);
    const { boat } = state;
    for (let i = 0; i < 60; i++) stepRace(state);
    const side = Math.sign(difference(boat.heading, boat.from));
    applyEvent(state, { tick: state.tick, type: "down", key: side > 0 ? "ArrowLeft" : "ArrowRight" });
    let head = 0;
    for (let i = 0; i < 400 && difference(boat.heading, boat.from) * side > -42; i++) {
      stepRace(state);
      if (difference(boat.heading, boat.from) * side > 20) continue;
      head++;
      expect(courseCue(state).turn * side).toBeLessThanOrEqual(0);
    }
    expect(head).toBeGreaterThan(20);
  });

  it("only watches: asking it changes nothing in the race, wherever the boat is", () => {
    for (const state of [start("expert"), start("fun"), justMissed("club", 0, 3, 3), justMissed("club", 2, 10, 8, 40)]) {
      for (let i = 0; i < 1500; i++) {
        stepRace(state);
        if (i % 25) continue;
        const before = structuredClone(state);
        navigate(state, state.nav);
        navigate(state, undefined);
        sailorGuide(state);
        expect(state).toEqual(before);
      }
    }
  });
});

describe("a racer on Hard, or in a club race", () => {
  it("is not told when to tack, but is told of a missed buoy and shown the way back", () => {
    for (const club of [false, true]) {
      const state = createRace({ assistance: club ? "club" : "expert", startMode: club ? "club" : "learn", physics: LIVE_PHYSICS,
        freshApproach: true, ...!club && { course: sprintCourse(1) } });
      while (state.countdown > 0) stepRace(state);
      const { boat } = state;
      for (const rival of state.rivals) rival.x += 500;
      Object.assign(boat, { phase: 1, leg: 0, speed: 1.8, steer: 0, heading: boat.from + 60, tack: "port" });
      Object.assign(boat, nearMark(courseMark(boat), 0, 0));
      boat.x += 30 * Math.sin((boat.from + 105) * Math.PI / 180);
      boat.z += 30 * Math.cos((boat.from + 105) * Math.PI / 180);
      state.sailors[0].recalled = false;
      state.announcementTime = 0;
      state.nav = undefined;
      expect(courseCue(state).tack).toBe(true);
      expect(coachingTip(state)).not.toContain("Time to tack");
      // Half way through a tack of her own she is told to carry on, as ever.
      Object.assign(boat, { heading: boat.from + 10, steer: -1 });
      expect(coachingTip(state)).not.toContain("No wind in the sail");
      Object.assign(boat, nearMark(courseMark(boat), 3, 3), { heading: boat.from + 60, steer: 0, markAngle: undefined });
      boat.markMissedTime = boat.time;
      boat.wrongSide = true;
      expect(coachingTip(state)).toContain("You missed buoy 1!");
      expect(countdownText(state)).toBe("MISSED!");
      expect(navigate(state, undefined).nav.back).toBeDefined();
    }
  });
});

describe("a buoy passed on the wrong side", () => {
  it("is said at once, big and in words, with the way back marked on the water", () => {
    const state = justMissed("club", 0, 3, 3, 40);
    expect(state.boat.markMissedTime).toBeDefined();
    expect(countdownText(state)).toBe("MISSED!");
    expect(missedMark(state.boat)).toBe("You missed buoy 1! Go back and keep it on your right.");
    // The sign shows where to go, and goes once she is so near that it would only cover her sail.
    expect(sailorGuide(justMissed("club", 0, 10, 8)).line).toBe("This way");
    // What went wrong comes first; how to turn for it follows once that has been read.
    expect(coachingTip(state)).toBe("You missed buoy 1! Go back and keep it on your right.");
  });

  it("shows no sign on the water while a powerboat is about to run her down", () => {
    const state = justMissed("club", 0, 10, 8);
    const { boat } = state, way = boat.heading * Math.PI / 180;
    state.wrecks = true;
    expect(sailorGuide(state).line).toBe("This way");
    state.pass = { kind: "Cruiser", x: boat.x + 12 * Math.sin(way), z: boat.z + 12 * Math.cos(way), heading: (boat.heading + 180) % 360,
      speed: 8, leg: 0, age: 3, stern: 5, seen: false, clean: false } as RaceState["pass"];
    expect(coachingTip(state)).toContain("Keep clear");
    expect(sailorGuide(state).line).toBe("");
    // Nor while she has a penalty to turn first.
    state.pass = null;
    expect(sailorGuide(state).line).toBe("This way");
    state.sailors[0].penalty = { degrees: 0, direction: 0, cleared: true };
    expect(sailorGuide(state).line).toBe("");
  });

  it("is over once she has rounded it", () => {
    const state = justMissed("club", 0, 3, 3);
    obey(state, { push: 0, rest: 0 }, 70, () => state.boat.leg > 0);
    expect(state.boat.markMissedTime).toBeUndefined();
    expect(missedMark(state.boat)).toBe("");
  });

  it("is not said to a sailor who passes it properly", () => {
    const state = start("fun");
    let missed = false;
    obey(state, { push: 0, rest: 0 }, 170, () => { missed ||= state.boat.markMissedTime !== undefined; return state.boat.finished; });
    expect(state.boat.finished).toBe(true);
    expect(missed).toBe(false);
  }, 30_000);
});
