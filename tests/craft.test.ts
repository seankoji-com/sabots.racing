// The powerboats, the rowing quads and the club's boats (src/render/craft).
import { Box3, type BufferGeometry, Group, InstancedMesh, Line3, Matrix4, Mesh, Raycaster, Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cabinLaunch, clubBoom, clubCloth, dinghy, rigPlan, supportRib } from "../src/render/craft/club-fleet";
import { MeshBuilder } from "../src/render/environment/build";
import { Paint, sail } from "../src/render/environment/club-fittings";
import { cruiser } from "../src/render/craft/cruiser";
import { riverCat } from "../src/render/craft/rivercat";
import { createSculls } from "../src/render/craft/sculls";
import { CREW, PERIOD, SPOON, strokeAt } from "../src/render/craft/stroke";
import { speedboat } from "../src/render/craft/speedboat";
import { createFish } from "../src/render/fish";
import { sailorModel } from "../src/render/sabot/sailor";
import type { SurfaceImpact } from "../src/render/water";
import { SCULL_RADIUS, SCULL_SPINE, rowingPose, ROWING_LANES } from "../src/sim/rowers";
import { passBeam } from "../src/sim/wash";

sailorModel.url = null;

/** The part of a boat low enough to run a Sabot down: below her rails and rigging. */
function hull(group: Group, top: number) {
  const box = new Box3(), p = new Vector3();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const { position } = object.geometry.attributes;
    for (let i = 0; i < position.count; i++) if (p.fromBufferAttribute(position, i).y < top) box.expandByPoint(p);
  });
  return box;
}

const triangles = (group: Group) => {
  let count = 0;
  group.traverse((object) => { if (object instanceof Mesh) count += object.geometry.attributes.position.count / 3; });
  return count;
};

function checkSurface(geometry: BufferGeometry) {
  const n = new Vector3();
  let corners = 0;
  const { position, normal } = geometry.attributes;
  expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
  for (let i = 0; i < normal.count; i++) {
    const length = n.fromBufferAttribute(normal, i).lengthSq();
    if (!(length > .99 && length < 1.01)) corners++;
  }
  // A normal can be finite but zero at a pointed bow or tail. Normalising
  // that in a shader can black out the whole triangle, even behind a sail.
  expect(corners).toBe(0);
}

it("shades the mullet right to the tips of the nose, fins and forked tail", () => {
  const scene = new Scene();
  createFish(scene);
  expect(scene.children.length).toBeGreaterThan(0);
  scene.traverse(object => { if (object instanceof Mesh) checkSurface(object.geometry); });
});

it("starts and ends the leap with the whole fish underwater and a splash on each crossing", () => {
  const scene = new Scene(), leap = createFish(scene);
  const mesh = scene.getObjectByName("fish") as Mesh;
  const p = new Vector3(), surface = .19;
  const jumps: number[] = [];
  let first = Infinity, last = Infinity, highest = -Infinity, spraying = false;
  leap.soon(0);
  for (let frame = 0; frame < 100; frame++) {
    const hits: SurfaceImpact[] = [];
    leap.update(frame / 60, { x: 0, z: 0, heading: 90 }, true, () => true, hits, () => surface);
    const spray = hits.some(hit => hit.spray > 0);
    if (spray && !spraying) jumps.push(frame);
    spraying = spray;
    if (!mesh.visible) continue;
    mesh.updateMatrix();
    last = -Infinity;
    for (let i = 0; i < mesh.geometry.getAttribute("position").count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrix);
      last = Math.max(last, p.y - surface);
    }
    if (first === Infinity) first = last;
    highest = Math.max(highest, last);
  }
  expect(first).toBeLessThan(0);
  expect(last).toBeLessThan(0);
  expect(highest).toBeGreaterThan(1);
  expect(jumps).toHaveLength(2);
  expect(mesh.visible).toBe(false);
});

describe("powerboats", () => {
  it("leaves the cruiser pilot visible through the side window", () => {
    const boat = cruiser();
    boat.updateMatrixWorld();
    const glass = boat.children.find(part => part instanceof Mesh && part.material.transparent);
    expect(glass).toBeDefined();
    for (const side of [-1, 1]) {
      // A wall behind a pane of tinted glass hides the whole driver.
      const ray = new Raycaster(new Vector3(side * 5, 1.89, 0.035), new Vector3(-side, 0, 0));
      const hits = ray.intersectObject(boat);
      expect(hits.map(hit => hit.object === glass)).toEqual([true, true]);
    }
  });

  it("looks through both sides of the RiverCat saloon, past the window posts", () => {
    const ferry = riverCat();
    ferry.updateMatrixWorld();
    const glass = ferry.children.find(part => part instanceof Mesh && part.material.transparent);
    expect(glass).toBeDefined();
    // Just over the seat backs, looking from one bank to the other.
    let open = 0, solid = 0;
    for (let i = 0; i < 61; i++) {
      const ray = new Raycaster(new Vector3(5, 2.70, -5.4 + i * 0.18), new Vector3(-1, 0, 0));
      const hits = ray.intersectObject(ferry);
      expect(hits.length).toBeGreaterThanOrEqual(2);
      if (hits[0].object !== glass) solid++;
      else if (hits.every(hit => hit.object === glass)) open++;
    }
    expect(solid).toBeGreaterThan(3);
    expect(open).toBeGreaterThan(28);
  });

  // Half length and half width are the ones the race runs Sabots down with (traffic in src/sim/wash.ts).
  it.each([
    ["Speedboat", speedboat, 3.5], ["Cruiser", cruiser, 4.5], ["RiverCat", riverCat, 9.5],
  ] as const)("%s is the size the race takes her to be", (kind, build, half) => {
    const boat = build(), box = hull(boat, 1);
    expect(Math.abs(-box.min.z - half)).toBeLessThan(0.7);
    expect(Math.abs(box.max.z - half)).toBeLessThan(0.7);
    expect(Math.abs(box.max.x - passBeam({ kind }))).toBeLessThan(0.2);
    expect(box.max.x).toBeCloseTo(-box.min.x, 1);
    // She sits in the water, not on it.
    expect(box.min.y).toBeLessThan(-0.3);
    // Three or four draws, and few enough triangles to pass by without a stutter.
    expect(boat.children.length).toBeLessThanOrEqual(5);
    expect(triangles(boat)).toBeLessThan(30_000);
    boat.traverse(object => { if (object instanceof Mesh) checkSurface(object.geometry); });
  });
});

describe("rowing quads", () => {
  const scene = new Scene(), row = createSculls(scene);
  const group = scene.getObjectByName("rowing-quads") as Group;
  const meshes = group.children as InstancedMesh[];

  it("lights the scull all the way to the bow", () => {
    for (const mesh of meshes) checkSurface(mesh.geometry);
  });

  it("plants every blade in the local wave and puts the splash under the spoon", () => {
    const blades = group.getObjectByName("sculling-oars") as InstancedMesh;
    const at = new Matrix4(), tip = new Vector3();
    const wave = (x: number, z: number, t: number) => .065 * Math.sin(2.1 * x + t) + .03 * Math.cos(1.1 * z - t);
    let shallowest = Infinity, lowestRecovery = Infinity, planted = 0;
    for (let step = 0; step < 100; step++) {
      const time = PERIOD * step / 100, clock = 47 + time;
      const hits: SurfaceImpact[] = [];
      row(time, true, undefined, wave, clock, hits);
      for (let i = 0; i < blades.count; i++) {
        blades.getMatrixAt(i, at);
        tip.set(SPOON, 0, 0).applyMatrix4(at);
        const height = tip.y - wave(tip.x, -tip.z, clock);
        const seat = Math.floor(i / 2); // port and starboard blades per seat
        const { phase } = strokeAt(time, ROWING_LANES[Math.floor(seat / CREW)], seat % CREW);
        if (phase > .05 && phase < .34) {
          shallowest = Math.min(shallowest, -height);
          const hit = hits.find(h => Math.hypot(h.x - tip.x, h.z + tip.z) < .001);
          expect(hit?.strength).toBeGreaterThan(.9);
          planted++;
        }
        if (phase > .5 && phase < .82) lowestRecovery = Math.min(lowestRecovery, height);
      }
    }
    expect(planted).toBeGreaterThan(440);
    expect(shallowest).toBeGreaterThan(.055);
    expect(lowestRecovery).toBeGreaterThan(.09);
  });

  it("lie where the race has them, as long as it takes them to be", () => {
    row(7, true);
    const shell = meshes[0], at = new Matrix4(), place = new Vector3();
    ROWING_LANES.forEach((lane, i) => {
      shell.getMatrixAt(i, at);
      place.setFromMatrixPosition(at);
      const pose = rowingPose(7, lane);
      expect(place.x).toBeCloseTo(pose.x);
      expect(place.z).toBeCloseTo(-pose.z);
    });
    shell.geometry.computeBoundingBox();
    const box = shell.geometry.boundingBox!;
    expect(Math.abs(box.max.z - (SCULL_SPINE + SCULL_RADIUS))).toBeLessThan(0.1);
  });

  it("keep every rower whole and in the boat right through the stroke", () => {
    const at = new Matrix4(), p = new Vector3(), boat = new Vector3();
    for (let time = 0; time < 2.4; time += 0.1) {
      row(time, true);
      for (const mesh of meshes) for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, at);
        expect(at.elements.every(Number.isFinite)).toBe(true);
        const crew = Math.floor(i / (mesh.count / 2)), pose = rowingPose(time, ROWING_LANES[crew]);
        p.setFromMatrixPosition(at);
        expect(p.distanceTo(boat.set(pose.x, 0, -pose.z))).toBeLessThan(4);
      }
    }
  });

  it("holds the grips and buries the blades on the drive, then feathers above the water", () => {
    const oars = group.getObjectByName("sculling-oars") as InstancedMesh;
    const hands = group.getObjectByName("sculling-hands") as InstancedMesh;
    const at = new Matrix4(), grip = new Vector3(), tip = new Vector3(), last = new Vector3();
    let buried = 0, feathered = 0, jump = 0, missing = 0;
    for (let i = 0; i <= 160; i++) {
      const time = PERIOD * i / 160;
      const { phase } = strokeAt(time, ROWING_LANES[0], 0);
      // A raised stretch of river, so tracking a fixed plane would fail.
      row(time, true, undefined, () => .085);
      hands.getMatrixAt(0, at);
      grip.setFromMatrixPosition(at);
      oars.getMatrixAt(0, at);
      missing = Math.max(missing, grip.distanceTo(new Vector3(-.9, 0, 0).applyMatrix4(at)));
      tip.set(SPOON, 0, 0).applyMatrix4(at);
      if (i) jump = Math.max(jump, tip.distanceTo(last));
      last.copy(tip);
      const vertical = Math.abs(at.elements[9]); // Blade width runs along its local Z.
      if (phase > .05 && phase < .34 && vertical > .9 && tip.y < .085) buried++;
      if (phase > .5 && phase < .82 && vertical < .1 && tip.y > .175) feathered++;
    }
    expect(missing).toBeLessThan(.001);
    expect(jump).toBeLessThan(.14);
    expect(buried).toBeGreaterThan(43);
    expect(feathered).toBeGreaterThan(48);
  });

  it("lets the shaft roll under the fingers without tipping the wrists sideways", () => {
    const oars = group.getObjectByName("sculling-oars") as InstancedMesh;
    const hands = group.getObjectByName("sculling-hands") as InstancedMesh;
    const grip = new Matrix4(), blade = new Matrix4();
    const shaft = new Vector3(), across = new Vector3();
    let alignment = 1, lift = 1;
    for (let i = 0; i < 96; i++) {
      row(PERIOD * i / 96, true);
      for (let k = 0; k < hands.count; k++) {
        hands.getMatrixAt(k, grip);
        oars.getMatrixAt(k, blade);
        shaft.setFromMatrixColumn(blade, 0);
        across.setFromMatrixColumn(grip, 0);
        alignment = Math.min(alignment, shaft.dot(across));
        lift = Math.min(lift, grip.elements[5]); // Vertical component of the back of the hand.
      }
    }
    expect(alignment).toBeGreaterThan(.999);
    expect(lift).toBeGreaterThan(.9);
  });
});

it("the club's boats sit on the deck or in the water, bow toward -z, coloured and lit", () => {
  for (const [model, half] of [[dinghy([0xff0000], false), 1.55], [dinghy([0x262c34], true), 3.2], [supportRib(0x1b3252, true), 2.5], [supportRib(0xb82e2a, false), 2.1], [cabinLaunch(), 3.3]] as const) {
    model.computeBoundingBox();
    const { min, max } = model.boundingBox!;
    expect(-min.z).toBeGreaterThan(half * 0.7);
    expect(-min.z).toBeLessThan(half * 1.15);
    expect(max.x - min.x).toBeLessThan(2.8);
    expect(model.attributes.color.count).toBe(model.attributes.position.count);
    checkSurface(model);
  }
});

it("keeps the racked sails in the boom track and every numeral on finite cloth", () => {
  for (const skiff of [false, true]) {
    const rig = rigPlan(skiff);
    const axis = new Line3(new Vector3(...clubBoom(rig, 0)), new Vector3(...clubBoom(rig, rig.chord(0) + .06)));
    for (let i = 0; i <= 20; i++) {
      const foot = new Vector3(...clubCloth(rig, i / 20, 0));
      const centre = axis.closestPointToPoint(foot, true, new Vector3());
      expect(foot.distanceTo(centre)).toBeLessThan(.022);
      expect(foot.y).toBeGreaterThan(centre.y);
    }
    // The long crossbar of a 7 used to extend past the mast on the narrower skiff.
    for (const fine of [true, false]) for (const number of ["7012", "3456", "7897"]) {
      const paint = new Paint(), builder = new MeshBuilder();
      sail(paint, new Matrix4(), rig, 0xeeeeee, 0x174b96, number, 33, fine);
      paint.graftInto(builder);
      checkSurface(builder.build());
    }
  }
});

it("the club's cabin launch floats with her bow in the water, not over it", () => {
  const model = cabinLaunch(), { position } = model.attributes;
  model.computeBoundingBox();
  const stem = model.boundingBox!.min.z;
  // Her lowest point in each half metre back from the stem's foot.
  for (let from = 0.5; from < 6; from += 0.5) {
    let low = Infinity;
    for (let i = 0; i < position.count; i++) {
      const back = position.getZ(i) - stem;
      if (back >= from && back < from + 0.5) low = Math.min(low, position.getY(i));
    }
    expect(low, `${from} m back from the stem`).toBeLessThan(-0.1);
  }
});
