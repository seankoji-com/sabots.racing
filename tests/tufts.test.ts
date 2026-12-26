// Grass, structures and the landing between the bank and the club slip.
import { readFileSync } from "node:fs";
import { Mesh } from "three";
import { describe, expect, it } from "vitest";
import { parseEnvironment } from "../src/render/environment/data";
import { MeshBuilder } from "../src/render/environment/build";
import { addClub } from "../src/render/environment/club";
import { clubLayout } from "../src/render/environment/club-layout";
import { drawnGround } from "../src/render/environment/drawn-ground";
import { addMirroredJetties } from "../src/render/environment/jetties";
import { createShore } from "../src/render/environment/shore";
import { lightingFor } from "../src/render/environment/sun";
import { createTerrain } from "../src/render/environment/terrain";
import { waterside } from "../src/render/environment/trees";
import { tuftPlaces } from "../src/render/environment/tufts";

const folder = new URL("../public/environment/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("lane-cove.json", folder), "utf8"));
const packed = readFileSync(new URL("lane-cove.bin", folder));
const data = parseEnvironment(manifest, packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer);

describe("grass on the banks", () => {
  const places = tuftPlaces(data, waterside(data));

  it("is there, and costs little", () => {
    expect(places.length).toBeGreaterThan(600);
    expect(places.length).toBeLessThan(7000);
  });

  it("stands on dry ground", () => {
    const { onSlip } = clubLayout(data);
    expect(places.some(p => onSlip(p.x, p.z, .3))).toBe(false);
    for (const { x, z, y } of places) {
      expect(y).toBeGreaterThan(1);
      expect(y).toBeCloseTo(data.ground(x, z));
    }
  });
});

it("joins both flights to the slip and the bank without gaps or grass through the steps", () => {
  const terrain = createTerrain(data, "high", lightingFor("afternoon"), true);
  const shore = createShore(data, "high", true, terrain.userData.shade);
  const ground = drawnGround([terrain, shore], 210);
  const builder = new MeshBuilder();
  addClub(builder, data);
  const path = new Mesh(builder.build());
  path.name = "terrain-steps";
  for (const a of Object.values(path.geometry.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
  const steps = drawnGround([path], 210);
  const { club } = data.manifest;
  const { along, front, deckSide, stairF } = clubLayout(data);
  // Walk the centre and both edges from the wet end of the flight to the last tread.
  for (const side of [-.56, 0, .56]) {
    let previous: number | null = null;
    for (let i = 0; i <= 258; i++) {
      const u = (2.88 - i * .05) * deckSide, f = stairF + side;
      const x = club.x + front.x * f + along.x * u, z = club.z + front.y * f + along.y * u;
      const top = steps(x, z), bank = ground(x, z);
      if (top === null || bank === null) throw new Error(`Missing step or bank at ${x}, ${z}`);
      expect(top).toBeGreaterThanOrEqual(bank);
      expect(top - bank).toBeLessThan(.72); // depth of the stone bed
      if (previous !== null) {
        expect(top - previous).toBeLessThan(.18);
        expect(top - previous).toBeGreaterThan(-.03);
      }
      previous = top;
    }
  }
});

it("mirrors the near jetties for next to nothing", () => {
  const builder = new MeshBuilder();
  addMirroredJetties(builder, data);
  // They share the time budget with the river on every frame.
  expect(builder.triangles).toBeGreaterThan(100);
  expect(builder.triangles).toBeLessThan(6000);
});
