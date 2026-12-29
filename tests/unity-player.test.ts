// The website's Unity player is built by hand and kept in unity/Player. These catch one that no longer fits the game.
import { existsSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PACKET_LENGTH, VERSION } from "../unity/Web/packet";
import { sourceStamp } from "../tools/unity/stamp.mjs";

const reader = readFileSync("unity/Assets/FleetFrame.cs", "utf8");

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
    expect(known.Version).toBe(VERSION);
    expect(reader).toContain("new float[Quads + Lanes * Quad]");
    expect(known.Quads + known.Lanes * known.Quad).toBe(PACKET_LENGTH);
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
