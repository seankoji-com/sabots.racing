import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from "three";
import { clubById } from "../src/harbour/clubs";
import { CLUB } from "../src/harbour/chart";
import { QUAY } from "../src/harbour/berths";
import { unit } from "../src/sim/math";
import { TICK } from "../src/sim/race";
import { CROSSINGS, footing, HARBOUR, LIGHTS, SPIT } from "../src/harbour/crossings";
import { ChaseCamera } from "../src/render/camera";
import { parseEnvironment } from "../src/render/environment/data";
import { lightingFor } from "../src/render/environment/sun";
import { createTrees } from "../src/render/environment/trees";
import { HarbourView } from "../src/render/harbour";
import { GroundShadows } from "../src/render/harbour/ground-shade";
import { openingLeaf } from "../src/render/harbour/bridges";
import { buildMask, buildTerrain, Ground, riverBank } from "../src/render/harbour/terrain";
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
  const opposite = at(HARBOUR.x + HARBOUR.height);
  expect(data[opposite + 2]).toBe(0);
  const sunset = buildMask(chart, HARBOUR, 30, new Vector3(-1, 1, 0).normalize(), mask.value, true);
  let next = sunset.next();
  while (!next.done) next = sunset.next();
  const evening = featherShoreMask(next.value);
  expect(evening[under + 2]).toBe(0);
  expect(evening[opposite + 2]).toBe(255);
  expect(evening.filter((_, i) => i % 4 !== 2)).toEqual(data.filter((_, i) => i % 4 !== 2));
  expect([...data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
});

test("moving the shore mask reuses only texels identical to tracing from scratch", () => {
  const sun = lightingFor("evening").direction;
  const make = (x: number, z: number, previous?: ShoreMask) => {
    const build = buildMask(chart, { x, z }, 30, sun, previous);
    let next = build.next();
    while (!next.done) next = build.next();
    return next.value;
  };
  const first = make(3712, -1664), copy = first.data.slice();
  for (const [x, z] of [[3840, -1664], [3584, -1536], [3712, -1792], [4736, -2688], [3717, -1664]]) {
    const moved = make(x, z, first);
    expect(Buffer.compare(moved.data, make(x, z).data)).toBe(0);
  }
  expect(Buffer.compare(first.data, copy)).toBe(0);
});

test("late river houses build across frames without changing the visible bank if the sailor leaves", () => {
  const { state } = outing();
  const world = {
    scene: new Scene(), lighting: lightingFor("afternoon"), environment: { group: new Group() },
    setHarbour() {},
  } as unknown as World;
  const water = { setShore() {}, invalidateReflectCache() {}, heightAt: () => 0 } as unknown as WaterView;
  const camera = new PerspectiveCamera(58, 16 / 9, .05, 5500);
  const view = new HarbourView(chart, world, water, "low");
  view.launch(state, 30);
  const sail = () => view.update(state.voyage, CLUB, 1, camera);
  sail();
  const land = view.group.getObjectByName("harbour-terrain") as Mesh, original = land.geometry;
  const data = parseEnvironment(JSON.parse(readFileSync("public/environment/lane-cove.json", "utf8")),
    Uint8Array.from(readFileSync("public/environment/lane-cove.bin")).buffer);
  const trees = createTrees(data, "low", true);
  const placement = () => trees.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh)
    .map(m => m.instanceMatrix.array.slice());
  const initial = placement();
  world.environment.group.add(trees);
  world.environment.assets = { data, trees, treeWind: new Vector3() };
  const houses = () => view.group.children.filter(c => c.name === "outer-houses").length;
  // Reading the house dimensions means we have reached that part of the rebuild.
  const dimensions = vi.spyOn(data.buildings, "getUint8");
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now += 2);
  try {
    for (let i = 0; i < 1000 && !dimensions.mock.calls.length; i++) sail();
    const partial = dimensions.mock.calls.length;
    expect(partial).toBeGreaterThan(0);
    expect(houses()).toBe(0);
    expect(land.geometry === original).toBe(true);
    expect(placement()).toEqual(initial);
    view.update(undefined, CLUB, 2, camera);
    expect(placement()).toEqual(initial);
    dimensions.mockClear();
    for (let i = 0; i < 1000 && !houses(); i++) sail();
    expect(houses()).toBe(1);
    expect(dimensions.mock.calls.length).toBeGreaterThan(partial);
    expect(land.geometry === original).toBe(false);
    view.update(undefined, CLUB, 3, camera);
    expect(placement()).toEqual(initial);
  } finally {
    clock.mockRestore();
    dimensions.mockRestore();
  }
});

test("the shore keeps the last complete set of shadows through a cancelled rebuild and moves them with the light", () => {
  const shade = new GroundShadows("high");
  const site = { x: 3040, z: -1700 };
  const group = new Group();
  const trees = new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 16);
  trees.name = "foreshore-trees";
  group.add(trees);
  for (let i = 0; i < trees.count; i++)
    trees.setMatrixAt(i, new Matrix4().makeScale(5, 16, 2).setPosition(site.x, 4, -site.z - 5 * i));

  const draw = (sun: Vector3) => {
    for (const _ of shade.prepare(site, sun, group)) { /* Complete the tile. */ }
    shade.install(site);
    return shade.map.image.data!;
  };
  const left = draw(new Vector3(1, 1, 0).normalize());
  const width = shade.map.image.width, middle = (width + 1) * width / 2;
  const reach = Math.round(8.8 * width * shade.frame.z);
  expect(left[middle]).toBeGreaterThan(100);
  expect(left[middle - reach]).toBeGreaterThan(100);
  expect(left[middle + reach]).toBe(0);
  const original = left.slice();
  const cancelled = shade.prepare({ x: site.x + 128, z: site.z }, new Vector3(0, 1, 0), group);
  expect(cancelled.next().done).toBe(false);
  cancelled.return();
  expect(shade.map.image.data).toBe(left);
  expect(shade.frame.x).toBe(site.x);
  expect(Buffer.compare(Buffer.from(left.buffer), Buffer.from(original.buffer))).toBe(0);
  const right = draw(new Vector3(-1, 1, 0).normalize());
  expect(right[middle - reach]).toBe(0);
  expect(right[middle + reach]).toBeGreaterThan(100);
  expect(draw(new Vector3(0, 1, 0))).toBe(left);
});

test("river strips draw contiguous banks, including the last triangle, and reset for a race", () => {
  const group = new Group(), geometry = new BufferGeometry(), material = new MeshBasicMaterial();
  const positions: number[] = [];
  for (let i = 0; i < 25; i++) {
    const x = i < 6 || i >= 22 ? 100 : 0;
    positions.push(x, 1, -10, x + 1, 1, -10, x, 2, -10);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(Array.from({ length: positions.length / 3 }, (_, i) => i));
  const strip = new Mesh(geometry, material);
  strip.name = "shore-strip";
  group.add(strip);
  const select = riverBank(group)!;
  const frustum = new Frustum().setFromProjectionMatrix(new PerspectiveCamera(60, 1, .1, 100).projectionMatrix);
  select(frustum);
  expect(geometry.groups).toEqual([{ start: 18, count: 48, materialIndex: 0 }]);
  group.position.x = -100;
  select(frustum);
  expect(geometry.groups).toEqual([{ start: 0, count: 18, materialIndex: 0 }, { start: 66, count: 9, materialIndex: 0 }]);
  expect(strip.material).toEqual([material]);
  select();
  expect(strip.material).toBe(material);
  expect(geometry.groups).toHaveLength(0);
  select(frustum);
  expect(geometry.groups).toHaveLength(2);
  geometry.dispose();
  material.dispose();
});

for (const quality of ["high", "low"] as const) {
  test(quality + " keeps the visible terrain and its reflection during turns at home and away", () => {
    const at = { x: 8704, z: -3456 };
    const build = buildTerrain(new Ground(chart), at, quality);
    let step = build.next();
    while (!step.done) step = build.next();
    const land = step.value, index = land.index!.array, points = land.attributes.position;
    const camera = new PerspectiveCamera(64, 16 / 9, .1, 5000);
    const frustum = new Frustum(), projection = new Matrix4(), p = new Vector3();
    const { start } = clubById("rose-bay");
    for (const offset of [new Vector3(), new Vector3(-start.x, 0, start.z)]) {
      camera.position.set(at.x + 65, 4, -at.z - 74).add(offset);
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        camera.lookAt(p.set(Math.cos(angle), -.06, Math.sin(angle)).add(camera.position));
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        land.select(frustum, offset);
        let drawn = 0, last = 0;
        for (const group of land.groups) {
          expect(group.start).toBeGreaterThanOrEqual(last);
          last = group.start + group.count;
          expect(last).toBeLessThanOrEqual(index.length);
          drawn += group.count;
        }
        expect(drawn).toBeLessThan(index.length);
        // Inspect the actual indexed squares independently of sector bounds.
        let group = 0;
        for (let j = 0; j < index.length; j++) {
          const run = land.groups[group];
          if (run && run.start === j) { j += run.count - 1; group++; continue; }
          p.fromBufferAttribute(points, index[j]).add(offset);
          if (frustum.containsPoint(p) || frustum.containsPoint(p.setY(-p.y))) {
            throw Error("Hidden shoreline in view at " + p.toArray());
          }
        }
      }
    }
    land.dispose();
  });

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
      const motion = { matches: false };
      vi.stubGlobal("matchMedia", () => motion);
      let view: HarbourView;
      try {
        view = new HarbourView(chart, world, water, quality);
      } finally {
        vi.unstubAllGlobals();
      }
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
      // One yield per frame makes a venue change and a rescue land in
      // the middle of a rebuild, regardless of the test machine's speed.
      let now = 0;
      const clock = vi.spyOn(performance, "now").mockImplementation(() => now += 2);
      try {
        const turn = () => view.update(state.voyage, next, 1, camera);
        const district = () => view.group.getObjectByName("harbour-district")!;
        const original = district(), initial = masks.length;
        const instances = original.children.filter(p => p instanceof InstancedMesh);
        let retired = 0;
        for (const mesh of instances) mesh.addEventListener("dispose", () => retired++);
        for (let i = 0; i < 30; i++) turn();
        expect(masks).toHaveLength(initial);
        expect(district()).toBe(original);
        const rescue = { x: 3440, z: -1430 };
        view.update(state.voyage, rescue, 2, camera);
        expect(masks).toHaveLength(initial + 1);
        expect(masks.at(-1)?.west).toBe(3456 - 384);
        expect(retired).toBe(instances.length);
        expect(retired).toBeGreaterThan(0);
        const precinct = view.group.getObjectByName("Luna Park midway");
        expect(precinct).toBeDefined();
        const ride = view.group.getObjectByName("North Shore train")!;
        expect(ride.visible).toBe(true);
        const boats = view.group.getObjectByName("Club sailing")!;
        const wheel = view.group.getObjectByName("Luna Park")!.children[1];
        expect(boats.visible).toBe(true);
        expect(wheel.rotation.z).not.toBe(0);
        motion.matches = true;
        view.update(state.voyage, rescue, 2.5, camera);
        expect(ride.visible).toBe(false);
        expect(boats.visible).toBe(false);
        expect(view.group.getObjectByName("Rose Bay seaplane")!.visible).toBe(false);
        expect(Math.abs(wheel.rotation.z)).toBe(0);
        motion.matches = false;
        view.update(state.voyage, rescue, 2.6, camera);
        expect(ride.visible).toBe(true);
        expect(boats.visible).toBe(true);
        const waterfront = district().children.map(mesh => mesh.name);
        for (let i = 0; i < 15; i++) view.update(state.voyage, { x: 3620, z: -1430 }, 3, camera);
        const rose = clubById("rose-bay");
        view.update(undefined, { x: 0, z: 0 }, 0, camera, rose);
        expect(view.group.position.x).toBe(-rose.start.x);
        expect(view.group.position.z).toBe(rose.start.z);
        expect(masks.at(-1)?.west).toBe(Math.round(rose.start.x / 128) * 128 - 384 - rose.start.x);
        expect(masks.at(-1)?.south).toBe(Math.round(rose.start.z / 128) * 128 - 384 - rose.start.z);
        expect(ride.visible).toBe(false);
        expect(view.group.getObjectByName("Club sailing")!.visible).toBe(false);
        expect(view.group.getObjectByName("Rose Bay seaplane")!.visible).toBe(false);
        expect(view.group.getObjectByName("Rose Bay flying boats")).toBeDefined();
        expect(view.group.getObjectByName("Luna Park midway")).toBeUndefined();
        view.update(state.voyage, rescue, 3, camera);
        expect(view.group.getObjectByName("Luna Park midway")).toBe(precinct);
        expect(district().children.map(mesh => mesh.name)).toEqual(waterfront);
        expect(view.group.children.filter(g => g.name === "harbour-district")).toHaveLength(1);
        expect(view.group.children).toHaveLength(children);
        // West of the club the course can be behind us while the outer
        // groves are still in view. Turning should keep those trees visible.
        for (const [x, z, heading, visible] of [
          [-1395, 745, 352, true], [-1395, 745, 350, true],
          [1410, -1338, 215, true], [2150, -630, 38, true],
          [3050, -1720, 90, false],
        ] as const) {
          const a = heading * Math.PI / 180;
          camera.position.set(x, 3.4, -z);
          camera.lookAt(x + Math.sin(a), 3.4, -z - Math.cos(a));
          view.update(state.voyage, { x, z }, 4, camera);
          expect(world.environment.group.visible, "river at heading " + heading).toBe(visible);
        }
      } finally {
        clock.mockRestore();
      }
    });
}
