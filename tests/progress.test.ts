import { afterEach, expect, it, vi } from "vitest";
import { hasUnsavedProgress, readProgress, retryProgress, writeProgress } from "../src/progress";
import { loadSeason, recordSeason, seasonTable } from "../src/timesheet";
import { createRace } from "../src/sim/race";
import { sprintCourse } from "../src/sim/boat";
import { saveStars } from "../src/stars";

afterEach(() => vi.unstubAllGlobals());

function device() {
  const values = new Map<string, string>();
  const store = {
    full: true,
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      if (store.full) throw new Error("Quota exceeded");
      values.set(key, value);
    },
  };
  vi.stubGlobal("localStorage", store);
  return { store, values };
}

it("keeps both races and the higher star score until the device can save again", () => {
  const { store, values } = device();
  const notice = { hidden: true, textContent: "" };
  vi.stubGlobal("document", { querySelectorAll: () => [notice] });
  const course = sprintCourse(1);
  const race = createRace({ course });
  race.mode = "finished";
  recordSeason(race);
  saveStars(course, false, 3);
  expect(recordSeason(race).races).toBe(2);
  expect(saveStars(course, false, 1)).toBe(3);
  expect(values.size).toBe(0);
  expect(notice.hidden).toBe(false);
  expect(retryProgress()).toBe(false);
  store.full = false;
  expect(retryProgress()).toBe(true);
  expect(notice.hidden).toBe(true);
  expect(loadSeason().races).toBe(2);
  expect(values.size).toBe(2);
});

it("never overwrites a later save from another tab on retry", () => {
  const { store, values } = device();
  values.set("best", "90");
  expect(writeProgress("best", "80")).toBe(false);
  expect(values.get("best")).toBe("90");
  values.set("best", "70");
  store.full = false;
  expect(retryProgress()).toBe(false);
  expect(values.get("best")).toBe("70");
  expect(readProgress("best")).toBe("80");
  expect(writeProgress("best", "70")).toBe(true);
  expect(hasUnsavedProgress()).toBe(false);
});

it("retains a record when the device blocks reads as well as writes", () => {
  vi.stubGlobal("localStorage", undefined);
  expect(readProgress("speed")).toBeNull();
  expect(writeProgress("speed", "12")).toBe(false);
  expect(readProgress("speed")).toBe("12");
  const { store, values } = device();
  store.full = false;
  expect(retryProgress()).toBe(true);
  expect(values.get("speed")).toBe("12");
});

it("recovers a blocked write when the last known result is still on disk", () => {
  const { store, values } = device();
  values.set("race", "old");
  expect(readProgress("race")).toBe("old");
  vi.stubGlobal("localStorage", undefined);
  expect(readProgress("race")).toBe("old");
  expect(writeProgress("race", "new")).toBe(false);
  vi.stubGlobal("localStorage", store);
  store.full = false;
  expect(retryProgress()).toBe(true);
  expect(values.get("race")).toBe("new");
});

it("protects an unseen save when storage recovers before the first write", () => {
  vi.stubGlobal("localStorage", undefined);
  expect(readProgress("unseen")).toBeNull();
  const { store, values } = device();
  store.full = false;
  values.set("unseen", "original");
  expect(writeProgress("unseen", "new")).toBe(false);
  expect(retryProgress()).toBe(false);
  expect(values.get("unseen")).toBe("original");
  expect(readProgress("unseen")).toBe("new");
  expect(writeProgress("unseen", "original")).toBe(true);
});

it("keeps valid season entries when another boat is damaged", () => {
  const { values } = device();
  const boat = { sail: "7000", boat: "Tom Tom", mine: true, races: 2, wins: 1, points: 30 };
  values.set("tom-tom-season-pointscore", JSON.stringify({
    races: 2, boats: { you: boat, missing: null, broken: { ...boat, wins: 3 } },
  }));
  expect(seasonTable(loadSeason())).toEqual([boat]);
});
