import { afterEach, describe, expect, it, vi } from "vitest";
import { canChoose, chooseEngine, handedOver, handOver, parseLaunch, takeLaunch, type Surroundings } from "../src/engine";

const desktop: Surroundings = { search: "", saved: null, failed: false, launch: null, away: false, coarse: false, webgl2: true, spare: false, small: false };
const pick = (changes: Partial<Surroundings>) => chooseEngine({ ...desktop, ...changes });

describe("which player draws the river", () => {
  it("is Unity on a desktop browser", () => {
    expect(pick({})).toBe("unity");
    expect(pick({ search: "?time=evening&quality=low" })).toBe("unity");
  });

  it("is Three.js on phones and tablets, and without WebGL 2, whatever was chosen", () => {
    for (const saved of [null, "unity"]) {
      expect(pick({ coarse: true, saved })).toBe("three");
      expect(pick({ webgl2: false, saved })).toBe("three");
    }
    expect(canChoose({ ...desktop, coarse: true })).toBe(false);
  });

  it("is Three.js for the rest of a visit on which Unity failed", () => {
    expect(pick({ failed: true })).toBe("three");
    expect(pick({ failed: true, saved: "unity" })).toBe("three");
  });

  it("holds the bigger download back from slow and metered connections unless it was asked for", () => {
    expect(pick({ spare: true })).toBe("three");
    expect(pick({ spare: true, saved: "unity" })).toBe("unity");
  });

  it("spares computers with few cores or little memory, unless it was asked for", () => {
    expect(pick({ small: true })).toBe("three");
    expect(pick({ small: true, saved: "unity" })).toBe("unity");
  });

  it("follows the sailor's choice in Settings", () => {
    expect(pick({ saved: "three" })).toBe("three");
    expect(pick({ saved: "nonsense" })).toBe("unity");
  });

  it("keeps the art checks and tools on the player they were made for", () => {
    for (const search of ["?studio", "?benchmark=1", "?telemetry=1", "?debugCam=abeam", "?liveries=1"])
      expect(pick({ search, saved: "unity" }), search).toBe("three");
    expect(pick({ search: "?telemetry=0" })).toBe("unity");
  });

  it("puts the address first, then a race handed over from the other player", () => {
    const launch = { engine: "three" as const, options: { freeWind: 11 } };
    expect(pick({ launch })).toBe("three");
    expect(pick({ launch, search: "?engine=unity" })).toBe("unity");
    expect(pick({ search: "?engine=three" })).toBe("three");
    expect(pick({ search: "?engine=unity", failed: true })).toBe("unity");
  });
});

describe("handing a race to the other player", () => {
  afterEach(() => vi.unstubAllGlobals());

  function page(store: Record<string, string> | null) {
    const visits: string[] = [];
    vi.stubGlobal("location", {
      href: "https://example.test/?engine=unity&time=evening", reload: () => visits.push("reload"),
      replace: (url: URL) => visits.push(String(url)), assign: (url: URL) => visits.push(String(url)),
    });
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store![key] ?? null,
      setItem: (key: string, value: string) => { store![key] = value; },
      removeItem: (key: string) => { delete store![key]; },
    });
    return visits;
  }

  it("carries the sail across the page load, once, and to the right player only", () => {
    const store = {}, visits = page(store);
    handOver("three", { options: { startMode: "learn", freeWind: 16 } });
    expect(visits).toEqual(["https://example.test/?time=evening"]);
    expect(takeLaunch("three")).toEqual({ engine: "three", options: { startMode: "learn", freeWind: 16 } });
    expect(takeLaunch("three")).toBeNull();
    handOver("three", { options: { freeWind: 11 } });
    expect(takeLaunch("unity")).toBeNull();
  });

  it("counts the two players as one visit", () => {
    page({});
    expect(handedOver()).toBe(false);
    handOver("three");
    expect(handedOver()).toBe(true);
    expect(handedOver()).toBe(false);
  });

  it("still arrives in the right player when nothing can be stored", () => {
    const visits = page(null);
    handOver("three", { options: { freeWind: 16 } });
    expect(visits).toEqual(["https://example.test/?engine=three&time=evening"]);
  });

  it("ignores anything it can't read", () => {
    for (const text of [null, "", "{", "7", '{"engine":"other","options":{}}', '{"engine":"three"}', '{"engine":"three","options":null}'])
      expect(parseLaunch(text), String(text)).toBeNull();
  });
});
