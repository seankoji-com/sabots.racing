import { describe, expect, it } from "vitest";
import { copy, receive } from "../public/recovery.mjs";
import { FLEET, liveryKey } from "../src/sim/fleet";
import { createSeries, recordRace } from "../src/sim/series";
import { CLUB_RIVALS } from "../src/sim/race";

const payload = entries => ({ type: "saves-v1", entries });
const key = "tom-tom-sailor-3:tom-tom-river-stars-v1";
const stars = [key, '{"points":3}'];

describe("recover browser saves", () => {
  it("accepts a club series and all roster boats", () => {
    const series = recordRace(createSeries(), Array(CLUB_RIVALS + 1).fill(305));
    for (const boat of FLEET) {
      const id = liveryKey(boat);
      const saves = [stars, ["tom-tom-boat", id], ["tom-tom-club-series-river:" + id, JSON.stringify(series)]];
      expect(receive(payload(saves))).toEqual(saves);
    }
  });

  it("only accepts binary motion blur settings", () => {
    for (const value of ["0", "1", "2"]) {
      const setting = [["tom-tom-motion-blur", value]];
      expect(receive(payload(setting))).toEqual(value === "2" ? [] : setting);
    }
  });

  it("rejects malformed messages and skips unknown, corrupt and out-of-range records", () => {
    for (const bad of [null, {}, { type: "old", entries: [] }, payload([stars, stars]), payload([[key, {}]]),
      payload([[key, "x".repeat(5_242_881)]])]) expect(() => receive(bad)).toThrow();
    const invalid = [["other", "1"], ["tom-tom-launch", "{}"], ["tom-tom-skill-stars-club", "4"],
      ["tom-tom-ghost-v9", '{"finishTime":5,"events":[{}]}'], ["tom-tom-clubhouse-v1", "{"],
      ["tom-tom-river-stars-v1", '{"points":99}'], ["tom-tom-sailor-5:tom-tom-help", "fun"]];
    expect(receive(payload([...invalid, stars]))).toEqual([stars]);
  });

  it("checks for conflicts at write time and only replaces on request", () => {
    const saved = new Map([[key, '{"points":1}']]);
    const store = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
    expect(copy(store, [stars], false)).toBe(0);
    expect(saved.get(key)).toBe('{"points":1}');
    expect(copy(store, [stars], true)).toBe(1);
    expect(saved.get(key)).toBe(stars[1]);
  });
});
