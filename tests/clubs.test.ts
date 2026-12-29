// The clubs round the harbour: each course fits its own water, and nothing at Lane Cove changes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { AWAY_REACH, createCruise } from "../src/cruise";
import { besideShed, CLUBS, clubById, clubGround, clubKey, fromShed, HOME, onCourse, onHarbour, openWater } from "../src/harbour/clubs";
import surveyed from "../src/harbour/clubs.json";
import { harbourFrom } from "../src/harbour/navigation";
import { savedClub, saveClub } from "../src/harbour/selection";
import { surveyClubs } from "../src/harbour/survey";
import { launchVoyage } from "../src/harbour/voyage";
import {
  atClub, coursePoint, courseSave, finishLine, lapCourse, lineEnds, markPoint, RIVER_COURSE, sailOn, SPRINT_LAPS, sprintCourse, startLine, waitingPosition,
} from "../src/sim/boat";
import { distance, unit } from "../src/sim/math";
import { createRace, LEARN_LAPS, LIVE_PHYSICS, stepRace } from "../src/sim/race";
import { clearCrossing, type Pass } from "../src/sim/wash";
import { courseName } from "../src/timesheet";
import { chart } from "./fixtures/harbour";

const AWAY = CLUBS.filter(club => club !== HOME);
const RIVER_LAPS_COURSE = lapCourse(LEARN_LAPS);
const COURSES = [...SPRINT_LAPS.map(laps => sprintCourse(laps)), RIVER_LAPS_COURSE, RIVER_COURSE];

afterEach(() => vi.unstubAllGlobals());

describe("the list of clubs", () => {
  it("starts with Lane Cove, and falls back to it", () => {
    expect(HOME.id).toBe("lane-cove");
    expect(clubById("atlantis")).toBe(HOME);
    expect(clubById(null)).toBe(HOME);
    expect(new Set(CLUBS.map(club => club.id)).size).toBe(CLUBS.length);
    expect(new Set(CLUBS.map(club => club.name)).size).toBe(CLUBS.length);
  });

  it("uses place names, never a real club's", () => {
    for (const { name, story } of CLUBS) {
      expect(name + " " + story).not.toMatch(/\b(club|squadron|sailing|association|yacht|skiff|amateur|royal)\b/i);
    }
  });

  it("was surveyed from the chart the game ships (run node tools/environment/clubs.mjs if not)", () => {
    expect(surveyClubs(chart)).toEqual(surveyed);
  });

  it("can be surveyed when a club has only just been added", async () => {
    vi.resetModules();
    vi.doMock("../src/harbour/clubs.json", () => ({ default: {} }));
    try {
      const { surveyClubs: survey } = await import("../src/harbour/survey");
      expect(survey(chart)).toEqual(surveyed);
    } finally {
      vi.doUnmock("../src/harbour/clubs.json");
      vi.resetModules();
    }
  });

  it("stands every shed on the shore, or on piles just off it, with its deck reaching the water", () => {
    for (const club of AWAY) {
      expect(Math.abs(chart.distance(club.shed.x, club.shed.z)), club.name).toBeLessThan(60);
      const edge = besideShed(club, club.apron, club.side);
      expect(chart.distance(edge.x, edge.z), club.name).toBeGreaterThan(0);
      expect(fromShed(club.shed.x, club.shed.z)).toBe(0);
      expect(clubGround(club.shed.x, club.shed.z)).toBe(true);
      expect(clubGround(club.launch.x, club.launch.z)).toBe(false);
    }
    // Lane Cove has its own surveyed ground.
    expect(fromShed(HOME.shed.x, HOME.shed.z)).toBe(Infinity);
  });
});

describe("a course off another club", () => {
  it("is Lane Cove's own at Lane Cove, and the same object each time it is asked for elsewhere", () => {
    for (const course of COURSES) {
      expect(atClub(course, HOME)).toBe(course);
      for (const club of AWAY) {
        const laid = atClub(course, club);
        expect(atClub(course, club)).toBe(laid);
        expect(laid).toMatchObject({ venue: club.id, laps: course.laps });
        expect(laid.marks).toHaveLength(course.marks.length);
      }
    }
  });

  it.each(AWAY)("has open water at $name on every leg, at the start, over the line and past the finish", club => {
    const clear = (at: { x: number; z: number }, what: string) =>
      expect(openWater(club.id, at.x, at.z), `${what} at ${at.x.toFixed()}, ${at.z.toFixed()}`).toBe(true);
    for (let lane = -3; lane <= 3; lane++) for (const row of [0, 1, 2]) clear(waitingPosition(lane, row), "waiting");
    for (const river of COURSES) {
      const course = atClub(river, club);
      const stops = [coursePoint(startLine.along, 0), ...course.marks.map(markPoint), ...lineEnds(finishLine(course))];
      for (let i = 1; i <= stops.length; i++) {
        const a = stops[i - 1], b = stops[i % stops.length], steps = Math.ceil(distance(a.x, a.z, b) / 4);
        for (let s = 0; s <= steps; s++) clear({ x: a.x + (b.x - a.x) * s / steps, z: a.z + (b.z - a.z) * s / steps }, "leg " + i);
      }
    }
  });

  it("knows no open water beyond what was surveyed, and never says no at Lane Cove", () => {
    expect(openWater("rose-bay", 5000, 0)).toBe(false);
    expect(openWater("rose-bay", NaN, 0)).toBe(false);
    expect(openWater("lane-cove", 5000, 0)).toBe(true);
  });

  it("agrees with the chart about where the water is", () => {
    for (const club of AWAY) for (let x = -300; x <= 200; x += 37) for (let z = -200; z <= 200; z += 37) {
      const at = onHarbour(club, { x, z });
      if (openWater(club.id, x, z)) expect(chart.distance(at.x, at.z), `${club.name} ${x} ${z}`).toBeGreaterThan(5);
      expect(onCourse(club, at).x).toBeCloseTo(x);
    }
  });
});

describe("racing off another club", () => {
  it.each(AWAY)("the fleet sails round at $name and stays on the water", club => {
    const course = atClub(sprintCourse(1), club);
    const state = createRace({ course, assistance: "fun", physics: LIVE_PHYSICS, wrecks: true, trafficRoll: .3 });
    let ashore = 0;
    for (let i = 0; i < 60 * 420 && state.rivals.some(boat => !boat.finished); i++) {
      stepRace(state);
      for (const boat of state.rivals) if (!openWater(club.id, boat.x, boat.z)) ashore++;
      if (state.pass && !openWater(club.id, state.pass.x, state.pass.z)) ashore++;
    }
    expect(state.rivals.filter(boat => !boat.finished).map(boat => boat.playerName ?? boat.entry?.name)).toEqual([]);
    expect(ashore).toBe(0);
  });

  it("puts a boat back on the course before she reaches the bank", () => {
    const club = clubById("snails-bay"), state = createRace({ course: atClub(sprintCourse(1), club), assistance: "fun", physics: LIVE_PHYSICS });
    state.countdown = 0;
    // The first cell to the west, along the start's own latitude, that isn't open.
    let x = 0;
    while (openWater(club.id, x, 0)) x -= 1;
    Object.assign(state.boat, { x, z: 0 });
    stepRace(state);
    expect(openWater(club.id, state.boat.x, state.boat.z)).toBe(true);
  });

  it.each(AWAY)("a finished boat at $name comes to rest on open water", club => {
    for (const river of COURSES) {
      const course = atClub(river, club), { boat } = createRace({ course });
      const [a, b] = lineEnds(finishLine(course));
      Object.assign(boat, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: finishLine(course).heading, speed: 2.4, finished: true });
      for (let i = 0; i < 60 * 400 && boat.speed > .01; i++) {
        sailOn(boat, 1 / 60);
        expect(openWater(club.id, boat.x, boat.z), `${course.id} at ${boat.x.toFixed()}, ${boat.z.toFixed()}`).toBe(true);
      }
      expect(boat.speed).toBeLessThan(.02);
    }
  });

  it("keeps a powerboat away where it would meet the shore", () => {
    const pass = (x: number, z: number, heading: number) => ({ x, z, heading, speed: 9, stern: 5 }) as Pass;
    expect(clearCrossing(pass(0, 0, 90), undefined)).toBe(true);
    expect(clearCrossing(pass(3000, 0, 90), "rose-bay")).toBe(false);
  });

  it("shows the menu's boat only on open water", () => {
    for (const club of AWAY) {
      const showcase = createRace({ assistance: "fun", freeWind: 11 });
      for (let i = 0; i < 120; i++) stepRace(showcase);
      const { x, z, heading } = showcase.boat, way = unit(heading);
      createCruise(showcase, () => AWAY_REACH);
      for (let d = -AWAY_REACH; d <= AWAY_REACH; d += 4) {
        expect(openWater(club.id, x + way.x * d, z + way.z * d), `${club.name}, ${d} m along`).toBe(true);
      }
    }
  });
});

describe("Free sail from another club", () => {
  it.each(AWAY)("puts her afloat off $name whatever the breeze, with room to get going", club => {
    for (const from of [30, 100, 175, 270]) {
      const state = createRace({ assistance: "fun", freeWind: 9, physics: LIVE_PHYSICS, wrecks: true });
      const voyage = launchVoyage(state, chart, from, club);
      expect(state.boat).toMatchObject(club.launch);
      expect(voyage.track).toEqual([club.launch]);
      const room = () => Math.min(chart.distance(state.boat.x, state.boat.z), voyage.berths.clearance(state.boat.x, state.boat.z));
      expect(room()).toBeGreaterThan(5);
      for (let i = 0; i < 60 * 10; i++) stepRace(state);
      expect(state.boat.recover, `capsized off ${club.name}, wind ${from}`).toBe(0);
      expect(room(), `aground off ${club.name}, wind ${from}`).toBeGreaterThan(0);
      expect(voyage.metres).toBeGreaterThan(5);
    }
  });

  it("shows the club and the Heads on the chart before setting off, whatever its shape", () => {
    const [, sz, , nz] = chart.data.heads;
    for (const club of AWAY) for (const [w, h] of [[500, 132], [268, 132], [460, 196], [300, 400], [1000, 500]]) {
      const frame = harbourFrom(club, chart, w, h), metres = frame.span / w;
      const down = (z: number) => h / 2 - (z - frame.z) / metres, along = w / 2 + (club.launch.x - frame.x) / metres;
      expect(along, club.name).toBeGreaterThan(8);
      expect(along, club.name).toBeLessThan(w - 8);
      for (const z of [club.launch.z, sz, nz]) {
        expect(down(z), `${club.name} ${w}×${h}`).toBeGreaterThan(31);
        expect(down(z), `${club.name} ${w}×${h}`).toBeLessThan(h - 13);
      }
    }
  });

  it("lays the start buoys off the club, and leaves the river's course as it was", () => {
    const river = JSON.stringify(COURSES), club = clubById("putney");
    const state = createRace({ assistance: "fun", freeWind: 9, physics: LIVE_PHYSICS });
    const before = state.buoys.map(({ x, z }) => onHarbour(club, { x, z }));
    launchVoyage(state, chart, 30, club);
    state.buoys.forEach((buoy, i) => {
      expect(buoy.x).toBeCloseTo(before[i].x);
      expect(buoy.z).toBeCloseTo(before[i].z);
    });
    expect(JSON.stringify(COURSES)).toBe(river);
  });
});

describe("what is kept for each club", () => {
  function stubStorage(refuse = false) {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => { if (refuse) throw new DOMException("no"); kept.set(key, value); },
    });
    return kept;
  }

  it("remembers the club, and starts at Lane Cove with nothing or nonsense saved", () => {
    const kept = stubStorage();
    expect(savedClub()).toBe(HOME);
    expect(saveClub(clubById("putney"))).toBe(true);
    expect(savedClub().id).toBe("putney");
    for (const key of kept.keys()) kept.set(key, "nowhere");
    expect(savedClub()).toBe(HOME);
  });

  it("says so when nothing can be saved", () => {
    stubStorage(true);
    expect(saveClub(clubById("putney"))).toBe(false);
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", undefined);
    expect(savedClub()).toBe(HOME);
  });

  it("leaves every save made at Lane Cove where it was, and gives each other club its own", () => {
    const save = (course: Parameters<typeof courseSave>[0]) => courseSave(course, "sprint", "other", "long-");
    expect(clubKey("best")).toBe("best");
    expect(save(sprintCourse(1))).toBe("sprint");
    expect(save(RIVER_LAPS_COURSE)).toBe("other");
    const names = CLUBS.flatMap(club => COURSES.map(course => save(atClub(course, club))));
    expect(new Set(names).size).toBe(CLUBS.length * COURSES.length);
  });

  it("names the course and the place on the time sheet", () => {
    const club = clubById("rodd-point");
    expect(courseName(atClub(sprintCourse(2), club))).toBe("Sprint ×2, Rodd Point");
    expect(courseName(atClub(RIVER_COURSE, club))).toBe("Long course, Rodd Point");
    expect(courseName(atClub(RIVER_LAPS_COURSE, club))).toBe("Local laps, Rodd Point");
    expect(courseName(RIVER_COURSE)).toBe("Full river");
  });
});
