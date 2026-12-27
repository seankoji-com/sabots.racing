import { expect, test } from "vitest";
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from "three";
import { CLUB } from "../src/harbour/chart";
import { QUAY } from "../src/harbour/berths";
import { unit } from "../src/sim/math";
import { TICK } from "../src/sim/race";
import { CROSSINGS, footing, HARBOUR, LIGHTS, SPIT } from "../src/harbour/crossings";
import { ChaseCamera } from "../src/render/camera";
import { lightingFor } from "../src/render/environment/sun";
import { HarbourView } from "../src/render/harbour";
import { openingLeaf } from "../src/render/harbour/bridges";
import { buildMask } from "../src/render/harbour/terrain";
import type { ShoreMask, WaterView } from "../src/render/water";
import { featherShoreMask } from "../src/render/water/shore";
import type { World } from "../src/render/world";
import { chart, outing } from "./fixtures/harbour";

test("the chase view eases past the club jetty without jumping between sight lines or losing the hull", () => {
  const { voyage, boat } = outing();
  Object.assign(boat, { x: -49.9, z: 119, heading: 0 });
  const camera = new ChaseCamera(16 / 9), open = new ChaseCamera(16 / 9);
  const a = camera.camera.position, b = open.camera.position;
  const last = a.clone(), lastOpen = b.clone();
  const hull = new Vector3();
  let worst = 0, closest = 0, edge = 0;
  for (let i = 0; i < 720; i++) {
    boat.heading = (i * .6) % 360;
    camera.update(boat, TICK, [], 0, { harbour: voyage, side: 1.1 });
    open.update(boat, TICK, [], 0, { side: 1.1 });
    if (i) worst = Math.max(worst, a.distanceTo(last) - b.distanceTo(lastOpen));
    closest = Math.max(closest, a.distanceTo(b));
    camera.camera.updateMatrixWorld();
    hull.set(boat.x, .25, -boat.z).project(camera.camera);
    edge = Math.max(edge, Math.abs(hull.x), Math.abs(hull.y));
    last.copy(a);
    lastOpen.copy(b);
  }
  expect(closest).toBeGreaterThan(2);
  expect(worst).toBeLessThan(.2);
  // One is the edge of the screen.
  expect(edge).toBeLessThan(.75);
});

test("each covered walkway at the Quay stays solid all the way to shore", () => {
  const { voyage } = outing();
  for (const [, x, z, heading, length] of QUAY) {
    const d = unit(heading);
    for (let i = 1; i < length; i++) {
      const e = x - i * d.x, n = z - i * d.z;
      expect(voyage.berths.clearance(e, n)).toBeLessThan(-.9);
    }
  }
});

test("the Spit lifts on approach and bridge foundations and lights occupy their chart positions", () => {
  const { voyage } = outing();
  for (const span of CROSSINGS) for (const u of span.piers) {
    const [x, z] = footing(span, u);
    expect(voyage.berths.clearance(x, z)).toBeLessThan(0);
  }
  for (const beacon of LIGHTS) expect(voyage.berths.clearance(beacon.x, beacon.z)).toBeLessThan(0);
  expect(voyage.berths.clearance(SPIT.x, SPIT.z)).toBeGreaterThan(10);
  const { group, update } = openingLeaf(new MeshBasicMaterial());
  const leaf = group.children[0];
  update(CLUB);
  expect(leaf.rotation.x).toBe(0);
  update({ x: SPIT.x + 116, z: SPIT.z });
  const part = leaf.rotation.x;
  expect(part).toBeGreaterThan(0);
  update(SPIT);
  expect(leaf.rotation.x).toBeGreaterThan(part);
  expect(leaf.rotation.x).toBeGreaterThan(1.3);
  update({ x: SPIT.x - 210, z: SPIT.z });
  expect(leaf.rotation.x).toBe(0);
});

test("the bridge throws shade in the sun direction without changing navigable depth or creating a tile seam", () => {
  const sun = new Vector3(1, 1, 0).normalize();
  const g = buildMask(chart, HARBOUR, 30, sun);
  let mask = g.next();
  while (!mask.done) mask = g.next();
  const { width, west, south, cell } = mask.value;
  const data = featherShoreMask(mask.value);
  const at = (x: number) => 4 * (Math.floor((HARBOUR.z - south) / cell) * width + Math.floor((x - west) / cell));
  const under = at(HARBOUR.x - HARBOUR.height);
  expect(data[under]).toBe(255);
  expect(data[under + 2]).toBe(255);
  expect(data[at(HARBOUR.x + HARBOUR.height) + 2]).toBe(0);
  expect([...data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
});

for (const quality of ["high", "low"] as const) {
  test(quality + " swaps a complete district, retires old buffers, restores the river and can launch again",
    { timeout: 45000 }, () => {
      const { state } = outing();
      const camera = new PerspectiveCamera(58, 16 / 9, .05, 5500);
      const activations: boolean[] = [];
      const scene = new Scene();
      const world = {
        scene, lighting: lightingFor("afternoon"), environment: { group: new Group() },
        setHarbour: (on: boolean) => activations.push(on),
      } as unknown as World;
      const masks: (ShoreMask | undefined)[] = [];
      const water = {
        setShore: (mask?: ShoreMask) => masks.push(mask),
        invalidateReflectCache: () => {}, heightAt: () => 0,
      } as unknown as WaterView;
      const view = new HarbourView(chart, world, water, quality);
      view.launch(state, 30);
      view.update(state.voyage, CLUB, 0, camera);
      expect(masks).toHaveLength(1);
      expect(masks[0]?.channels).toBe(4);
      const terrain = scene.getObjectByName("harbour-terrain") as Mesh;
      const geometry = terrain.geometry, children = view.group.children.length;
      let disposed = 0;
      geometry.addEventListener("dispose", () => disposed++);
      const next = { x: CLUB.x + 155, z: CLUB.z - 60 };
      for (let i = 0; i < 300 && masks.length < 2; i++) {
        view.update(state.voyage, next, 1 + i / 60, camera);
        if (masks.length < 2) expect(terrain.geometry).toBe(geometry);
      }
      expect(masks).toHaveLength(2);
      expect(terrain.geometry === geometry).toBe(false);
      expect(disposed).toBe(1);
      expect(view.group.children.length).toBe(children);
      view.update(undefined, CLUB, 0, camera);
      expect(view.group.visible).toBe(false);
      expect(masks.at(-1)).toBeUndefined();
      expect(world.environment.group.visible).toBe(true);
      view.launch(state, 275);
      view.update(state.voyage, CLUB, 0, camera);
      expect(masks.at(-1)?.west).toBe(masks[0]?.west);
      expect(activations).toEqual([true, false, true]);
      expect(view.group.children.length).toBe(children);
      expect(state.boat).toMatchObject(CLUB);
    });
}
