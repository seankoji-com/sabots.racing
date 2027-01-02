// The website's Unity player is built by hand and kept in unity/Player. These catch one that no longer fits the game.
import { existsSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { PerspectiveCamera } from "three";
import { describe, expect, it, vi } from "vitest";
import { personalBest } from "../unity/Web/ghost";
import { SPRINT, PROTOTYPE_COURSE } from "../src/sim/boat";
import { TOM_TOM } from "../src/sim/fleet";
import { createRace } from "../src/sim/race";
import { Packet, PACKET_LENGTH, VERSION } from "../unity/Web/packet";
import { sourceStamp } from "../tools/unity/stamp.mjs";

const reader = readFileSync("unity/Assets/FleetFrame.cs", "utf8");

it("keeps a session ghost for Race again but never carries it onto another course", () => {
  const setItem = vi.fn();
  vi.stubGlobal("window", { addEventListener() {} });
  let raw = '{"physics":99}';
  vi.stubGlobal("localStorage", { getItem: () => raw, setItem });
  try {
    const ghost = personalBest({ addEventListener: vi.fn(), setAttribute: vi.fn(), disabled: true, title: "", textContent: "" } as unknown as HTMLButtonElement);
    ghost.reset(SPRINT);
    ghost.save({ finishTime: 90, events: [] });
    ghost.reset(SPRINT);
    expect(ghost.draw(0)).toBeDefined();
    raw = JSON.stringify({ assistance: "fun", finishTime: 80, events: [] });
    ghost.reset(SPRINT);
    expect(ghost.draw(0)?.twoUp).toBe(true);
    raw = JSON.stringify({ assistance: "club", finishTime: 100, events: [] });
    ghost.reset(SPRINT);
    expect(ghost.draw(0)?.twoUp).toBe(true);
    raw = '{"physics":99}';
    ghost.reset(PROTOTYPE_COURSE);
    expect(ghost.draw(0)).toBeUndefined();
    expect(setItem).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("the kept Unity player", () => {
  it("was built from the sources beside it (if not, see 'Changing the player' in unity/README.md)", () => {
    const built = JSON.parse(readFileSync("unity/Player/built-from.json", "utf8"));
    expect(built.sources).toBe(sourceStamp());
    expect(built.quick, "packed only to look at").toBeUndefined();
  });

  it("reads the packet the page writes", () => {
    const known: Record<string, number> = {};
    for (const [, list] of reader.matchAll(/public const int ([^;]+);/g)) {
      for (const [, name, sum] of list.matchAll(/(\w+) = ([^,]+)/g)) {
        const numbers = sum.replace(/[A-Z]\w*/g, word => String(known[word]));
        expect(numbers, name).toMatch(/^[\d\s+*]+$/);
        known[name] = numbers.split("+").reduce((total, term) => total + term.split("*").reduce((product, n) => product * Number(n), 1), 0);
      }
    }
    const state = createRace({ assistance: "club" }), packet = new Packet();
    const f = new Float32Array(PACKET_LENGTH);
    for (const still of [true, false]) {
      packet.send(f, {
        state, boats: [state.boat], selected: TOM_TOM, twoUp: true, camera: new PerspectiveCamera(),
        preview: false, lesson: false, dt: 0, showWind: false, still, time: 0, tick: 0,
        preset: 0, daylight: .5, sun: { x: -.75, y: .25, z: .5 }, jump: true, line: 0,
      });
      expect([...f.slice(known.Sunlight, known.Sunlight + 3)]).toEqual([-.75, .25, -.5]);
      expect(f[known.Sunlight + 7]).toBe(Number(still));
    }
    // A stationary hull meets a wake on its starboard bow. The
    // audio impulse and the Unity spray must start on the same frame.
    Object.assign(state.boat, { speed: 0, heading: 0 });
    packet.heightAt = (x, _z, time) => time >= 1.05 && x > state.boat.x ? .106 : 0;
    const sample = (time: number, jump: boolean) => packet.send(f, {
      state, boats: [state.boat], selected: TOM_TOM, twoUp: true, camera: new PerspectiveCamera(),
      preview: false, lesson: false, dt: .05, showWind: false, still: false, time, tick: time * 60,
      preset: 0, daylight: .5, sun: { x: -.75, y: .25, z: .5 }, jump, line: 0,
    });
    sample(1, true);
    expect(f[known.Bow + 2]).toBe(0);
    sample(1.05, false);
    const impact = packet.bow!.strength;
    expect(impact).toBeGreaterThan(.3);
    expect(f[known.Bow + 2]).toBeCloseTo(impact);
    expect(f[known.Bow + 3]).toBe(0);
    sample(1.10, false);
    expect(packet.bow!.strength).toBe(0);
    expect(f[known.Bow + 2]).toBeCloseTo(impact);
    expect(f[known.Bow + 3]).toBeCloseTo(.05);
    sample(1.15, true);
    expect(f[known.Bow + 2]).toBe(0);
    state.pass = {kind:"Speedboat",heading:0,speed:8,leg:2,age:0,x:10,z:0,stern:3.5,clean:false,seen:false};
    sample(2, false);
    expect(f[24]).toBe(5);
    state.pass.kind = "Cruiser";
    sample(2.05, false);
    expect(f[24]).toBe(6);
    state.pass.kind = "RiverCat";
    sample(2.1, false);
    expect(f[24]).toBe(3);
    state.pass = null;
    sample(2.15, false);
    expect(f[24]).toBe(0);
    sample(19, true);
    sample(22.9, false);
    expect(f[known.Flock]).toBe(3);
    sample(23, false);
    expect(f[known.Flock]).toBe(4);
    sample(38, true);
    sample(41.9, false);
    expect(f[known.Flock]).toBe(1);
    const diver=known.Flock+1+5*known.Bird;
    expect(f[diver+11]).toBeGreaterThan(4);
    sample(42.2, false);
    expect(f[diver+7]).toBe(0);
    expect(known.Version).toBe(VERSION);
    expect(reader).toContain("new float[Visitor + 7]");
    expect(known.Visitor).toBe(known.Quads + known.Lanes * known.Quad);
    expect(known.Visitor + 7).toBe(PACKET_LENGTH);
  });

  it("is told that a best race sailed alone was, though the sailor now has a crew", () => {
    const state = createRace({ assistance: "fun" }), f = new Float32Array(PACKET_LENGTH);
    const { boat } = createRace({ assistance: "club" });
    new Packet().send(f, {
      state, boats: [state.boat], selected: TOM_TOM, twoUp: true, ghost: { boat, entry: TOM_TOM, twoUp: false },
      camera: new PerspectiveCamera(), preview: false, lesson: false, dt: 0, showWind: false, still: true, time: 0, tick: 0,
      preset: 0, daylight: 0, sun: { x: 0, y: 1, z: 0 }, jump: true, line: 0,
    });
    const at = (name: string) => Number(reader.match(new RegExp(name + " = (\\d+)"))![1]);
    const [own, ghost] = [0, 1].map(i => f.subarray(at("FirstBoat") + i * at("Stride")));
    expect([own[18], ghost[18]]).toEqual([0, 1]);
    expect([own[15], ghost[15]]).toEqual([1, 0]);
  });

  it("is whole", () => {
    const program = brotliDecompressSync(readFileSync("unity/Player/engine.wasm.br"));
    expect(program.subarray(0, 4).toString("latin1")).toBe("\0asm");
    expect(brotliDecompressSync(readFileSync("unity/Player/engine.framework.js.br")).toString()).toContain("tomTomUpdate");
    expect(readFileSync("unity/Player/engine.loader.js", "utf8")).toContain("createUnityInstance");
    for (const time of ["morning", "afternoon", "evening"]) {
      const still = `unity/Player/river-${time}.webp`;
      expect(existsSync(still) && readFileSync(still).length, still).toBeGreaterThan(20_000);
    }
  });
});
