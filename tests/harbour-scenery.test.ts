import { readFileSync } from "node:fs";
import { Group, InstancedMesh, Matrix4, Mesh, Texture, Vector3 } from "three";
import { expect, test } from "vitest";
import { HARBOUR } from "../src/harbour/crossings";
import { CLUBS } from "../src/harbour/clubs";
import { parseEnvironment } from "../src/render/environment/data";
import { houseBase } from "../src/render/environment/houses";
import { lightingFor } from "../src/render/environment/sun";
import { createTrees } from "../src/render/environment/trees";
import { treeFootings } from "../src/render/harbour";
import { campground, eastQuay } from "../src/render/harbour/precincts";
import { flight } from "../src/render/harbour/flight";
import { clubSailing, Reach, reaches } from "../src/render/harbour/sailing";
import { districts } from "../src/render/harbour/scenery";
import { Ground } from "../src/render/harbour/terrain";
import { harbourTraffic } from "../src/render/harbour/traffic";
import { waterfront } from "../src/render/harbour/waterfront";
import { rowingPose } from "../src/sim/rowers";
import { chart, outing } from "./fixtures/harbour";

function finish<T>(job: Generator<void, T>) {
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
}

const { voyage, state } = outing();
const { berths } = voyage;
const vec = new Vector3(), transform = new Matrix4();

// A solid object is safe only inside a charted bank or an existing pier
// envelope, including the dinghy clearance used by Voyage.coast.
function protrudes(x: number, z: number) {
  return chart.distance(x, z) > 2.6 && berths.pierClearance(x, z) > 1.35;
}

test("plants the outer river trees on the harbour bank and restores the Lane Cove scene", () => {
  const local = parseEnvironment(JSON.parse(readFileSync("public/environment/lane-cove.json", "utf8")),
    Uint8Array.from(readFileSync("public/environment/lane-cove.bin")).buffer);
  const terrain = new Ground(chart);
  terrain.river = local;
  const trees = createTrees(local, "low", true);
  const meshes = trees.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh);
  const placement = () => meshes.map(m => m.instanceMatrix.array.slice());
  const original = placement();
  const match = finish(treeFootings(trees, terrain));
  match(true);
  let shifted = 0, stowed = 0;
  for (const [n, mesh] of meshes.entries()) {
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const j = 16 * i + 12, x = m[j], z = -m[j + 2];
      if (campground(x, z)) {
        expect(m[j + 1]).toBeLessThan(-50);
        stowed++;
        continue;
      }
      if (m[j + 1] === original[n][j + 1]) continue;
      shifted++;
      const sink = local.ground(x, z) - original[n][j + 1];
      expect(terrain.height(x, z) - m[j + 1]).toBeCloseTo(sink + .25, 3);
    }
  }
  expect(shifted).toBeGreaterThan(10);
  expect(stowed).toBeGreaterThan(0);
  match(false);
  expect(placement()).toEqual(original);
  // A diagonal foundation reaches the downhill corner, even on a north-facing slope.
  const bank = (x: number, z: number) => .06 * x + .6 * z;
  const base = houseBase(bank, 0, 0, 15, 9, Math.PI / 4, 0);
  expect(base).toBeLessThan(-5);
});

const views = [
  [-14712, 2588, "Parramatta Quay"], [-8211, 118, "Karangi and Heroic"], [-7860, 1750, "Rhodes"],
  [-4710, -402, "Cabarita Park"], [-1650, -3040, "Rodd Island"], [-402, -1520, "Snapper Island"],
  [201, -886, "Cockatoo Island"], [1500, -3200, "Glebe Island silos"], [2150, -630, "Coal Loader"],
  [2843, -3460, "Maritime Museum"], [3252, -1700, "Walsh Bay"], [3508, -1422, "Luna Park midway"],
  [3877, -2323, "Overseas Passenger Terminal"], [5390, -2630, "Garden Island"],
  [6910, -1927, "Bradleys Head mast"], [7810, -401, "Clifton Gardens baths"], [7860, 1380, "Balmoral"],
  [7932, -2167, "Shark Island"], [8709, -3595, "Rose Bay flying boats"], [10173, -690, "Watsons Bay"],
] as const;

for (const quality of ["low", "high"] as const) {
  test(quality + " keeps all landmark footprints inside the existing chart and reuses them on return", () => {
    const seen = new Map<string, Mesh>();
    const port = waterfront(quality);
    let total = 0;
    for (const [x, z, name] of [...views, ...views.slice().reverse()]) {
      const visible = finish(port.prepare({ x, z }));
      expect(visible.map(site => site.name)).toContain(name);
      expect(visible.length).toBeLessThanOrEqual(12);
      for (const mesh of visible) {
        if (seen.has(mesh.name)) {
          expect(mesh).toBe(seen.get(mesh.name));
          continue;
        }
        seen.set(mesh.name, mesh);
        const p = mesh.geometry.attributes.position;
        total += p.count / 3;
        expect(p.count).toBeLessThan(6000 * 3);
        for (let i = 0; i < p.count; i++) {
          vec.fromBufferAttribute(p, i);
          if (!Number.isFinite(vec.lengthSq()) || protrudes(vec.x, -vec.z))
            throw Error(mesh.name + " outside its site at " + vec.toArray());
        }
      }
    }
    expect(seen.size).toBe(24);
    expect(total).toBeLessThan(60000);
  });

  test(quality + " keeps sheds, rock shelves, walls and beach gear out of the sailing lanes", { timeout: 20000 }, () => {
    const ground = new Ground(chart), texture = new Texture();
    const data = parseEnvironment(JSON.parse(readFileSync("public/environment/lane-cove.json", "utf8")),
      Uint8Array.from(readFileSync("public/environment/lane-cove.bin")).buffer);
    ground.river = data;
    const make = districts(ground, lightingFor("afternoon"), quality,
      { data, trees: new Group(), canopy: texture, spires: texture, facades: texture, treeWind: new Vector3() });
    const names = new Set<string>();
    for (const [x, z] of [[-76, 112], [1150, 320], [-3800, -600], [8200, -2400], [10173, -690], [3508, -1422], [3875, -2428], [7810, -401], [10161, -567], [10540, 3920], [1870, -1515]]) {
      const group = finish(make({ x, z }));
      expect(group.children.length).toBeLessThanOrEqual(46);
      let count = 0;
      for (const mesh of group.children) {
        if (!(mesh instanceof InstancedMesh)) throw Error("Unbatched shore detail");
        count += mesh.count;
        if (!/^foreshore-(boat-sheds|slipways|sea-walls|beach-chairs|dinghies|reef|passengers|picnic-sails|boat-racks|lifebuoys|patrol-flags|rushes)$/.test(mesh.name)) continue;
        names.add(mesh.name);
        mesh.geometry.computeBoundingBox();
        const { min, max } = mesh.geometry.boundingBox!;
        for (let j = 0; j < mesh.count; j++) {
          mesh.getMatrixAt(j, transform);
          for (const u of [min.x, max.x]) for (const w of [min.z, max.z]) {
            vec.set(u, 0, w).applyMatrix4(transform);
            if (protrudes(vec.x, -vec.z)) throw Error(mesh.name + " in open water at " + vec.toArray());
          }
        }
      }
      expect(count).toBeLessThan(quality === "high" ? 48000 : 24000);
    }
    expect([...names].sort()).toEqual([
      "beach-chairs", "boat-racks", "boat-sheds", "dinghies", "lifebuoys", "passengers",
      "patrol-flags", "picnic-sails", "reef", "rushes", "sea-walls", "slipways",
    ].map(name => "foreshore-" + name));
  });

  test(quality + " sets the eastern Quay arcade back from the wall and keeps a level public walk", () => {
    const ground = new Ground(chart);
    const group = finish(districts(ground, lightingFor("afternoon"), quality)({ x: 3860, z: -2460 }));
    const paving: Matrix4[] = [], tables: Vector3[] = [];
    let balconyEdges = 0;
    for (const mesh of group.children) {
      if (!(mesh instanceof InstancedMesh) || !/^foreshore-(balconies|picnic-sails|houses|wharves)$/.test(mesh.name)) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, transform);
        vec.setFromMatrixPosition(transform);
        if (!eastQuay(vec.x, -vec.z)) continue;
        if (mesh.name === "foreshore-picnic-sails") tables.push(vec.clone());
        if (mesh.name === "foreshore-wharves" && vec.y < 2.3) paving.push(transform.clone().invert());
        if (mesh.name === "foreshore-balconies" && vec.y > 10) balconyEdges++;
        for (const u of [-.5, .5]) for (const w of [-.5, .5]) {
          vec.set(u, 0, w).applyMatrix4(transform);
          if (protrudes(vec.x, -vec.z)) throw Error(mesh.name + " breaks the quay wall at " + vec.toArray());
        }
      }
    }
    expect(tables.length).toBeGreaterThan(8);
    for (const table of tables) {
      expect(ground.height(table.x, -table.z)).toBeLessThan(table.y);
      expect(paving.some(inv => {
        vec.copy(table).applyMatrix4(inv);
        return Math.abs(vec.x) < .5 && Math.abs(vec.z) < .5 && Math.abs(vec.y - .5) < .001;
      })).toBe(true);
    }
    expect(balconyEdges).toBeGreaterThan(40);
  });

  test(quality + " limits the sailing wash, keeps space for ferries and clears the buffer next frame", () => {
    const traffic = harbourTraffic(quality);
    const wake = traffic.group.getObjectByName("harbour-wake") as Mesh;
    const { drawRange, attributes } = wake.geometry;
    const ferry = voyage.vessels.find(v => v.speed > 4)!;
    const course = new Reach(reaches[0]);
    course.position(0, 1, 3, ferry);
    const draw = () => traffic.update([ferry], ferry, 3, () => 0);
    draw();
    const spray = drawRange.count;
    expect(spray).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) traffic.sailWash(course, 3, .15, .06, .9);
    draw();
    expect(drawRange.count).toBe(spray + 12 * 2 * 6 * 6);
    expect(drawRange.count).toBeLessThanOrEqual(attributes.position.count);
    expect(attributes.position.getY(0)).toBeGreaterThan(.15);
    expect(attributes.color.getW(1)).toBeGreaterThan(0);
    traffic.update([], ferry, 4, () => 0);
    expect(drawRange.count).toBe(0);
    expect(wake.visible).toBe(false);
    draw();
    expect(drawRange.count).toBe(spray);
    expect(wake.visible).toBe(true);
  });
}

test("the fleet can tack in every wind without blocking approaches, ferry tracks or rowing lanes", () => {
  const runs = new Set(voyage.vessels.map(v => v.run));
  for (const spec of reaches) {
    const course = new Reach(spec);
    const { x, z, radius, scale } = course;
    // The shortest loops need their full width when a player gives chase.
    if (course.count > 1) expect(radius).toBeGreaterThan(5 * (2.6 + 5.4 * scale));
    const gap = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) - radius;
    let room = Infinity;
    for (const r of runs) for (const p of r.track) room = Math.min(room, gap(p) - r.stern - r.beam);
    for (const p of berths.boats) room = Math.min(room, gap(p) - p.length * 1.5);
    for (const club of CLUBS) room = Math.min(room, gap(club.launch), gap(club.start));
    for (let i = 0; i < 160; i++) room = Math.min(room, gap(rowingPose(i, 1)) - 8);
    for (const p of [...state.buoys, ...state.outing!.course.targets]) room = Math.min(room, gap(p));
    for (let i = 0; i < 120; i++) {
      const a = Math.PI * i / 60, u = x + Math.cos(a) * radius, w = z + Math.sin(a) * radius;
      room = Math.min(room, chart.distance(u, w), berths.pierClearance(u, w), chart.entrance(u, w));
    }
    expect(room, "room to pass near " + x + "," + z).toBeGreaterThan(2.6 + 10 * scale);
  }
});

test("crossing the player's bow, reversing the helm and restarting never pull a yacht through the dinghy", () => {
  const far = { x: -27000, z: 0 };
  for (const spec of reaches) {
    const c = new Reach(spec);
    let clearance = Infinity, bound = 0, bank = Infinity;
    for (const wind of [.4, 3.1, 4.8]) for (let j = 0; j < 10; j++) {
      const centre = (1 + j / 10) * c.length;
      c.position(0, wind, centre, far);
      const x = c.east, z = c.north;
      for (let k = -120; k <= 120; k++) {
        const player = { x: x + .34 * k * Math.cos(j), z: z - .31 * k * Math.sin(j) };
        c.position(0, wind, centre + k * .22, player);
        clearance = Math.min(clearance, Math.hypot(c.east - player.x, c.north - player.z));
        bank = Math.min(bank, chart.distance(c.east, c.north), berths.pierClearance(c.east, c.north));
        bound = Math.max(bound, Math.hypot(c.east - c.x, c.north - c.z));
      }
    }
    expect(clearance).toBeGreaterThanOrEqual(2.59 + 5.4 * c.scale);
    expect(bank).toBeGreaterThan(4.6 * c.scale);
    expect(bound).toBeLessThan(c.radius + 1.37 * (2.6 + 5.4 * c.scale));
  }
  const fleet = clubSailing();
  fleet.update({ x: 80, z: -51 }, 0, 30, 9, () => .11);
  const initial = fleet.boats.instanceMatrix.array.slice();
  expect(fleet.boats.count).toBeGreaterThan(0);
  fleet.update({ x: 8824, z: -3020 }, 1000, 175, 14, () => .1);
  fleet.reset();
  fleet.update({ x: 80, z: -51 }, 0, 30, 9, () => .11);
  const n = 16 * fleet.boats.count;
  expect(fleet.boats.instanceMatrix.array.slice(0, n)).toEqual(initial.slice(0, n));
});

test("the foreshore buildings and the rock cut stand clear of the elevation tiles", () => {
  const ground = new Ground(chart), port = waterfront("high");
  ground.river = parseEnvironment(JSON.parse(readFileSync("public/environment/lane-cove.json", "utf8")),
    Uint8Array.from(readFileSync("public/environment/lane-cove.bin")).buffer);
  // Check the small details separately. A tall roof at the other end of
  // the island could otherwise hide a completely buried picnic shelter.
  for (const [site, x, z, w, d, above] of [
    ["Cabarita Park", -4816, -555, 16, 10, 3.3],
    ["Balmoral", 7521, 1504, 9, 9, 8],
    ["Balmoral", 7585, 1540, 38, 13, 2.25],
    ["Goat Island", 2350, -1749, 21, 36, 12],
    ["Cockatoo Island", 213, -1051, 81, 16, 10],
  ] as const) {
    const mesh = finish(port.prepare({ x, z })).find(m => m.name === site)!;
    const p = mesh.geometry.attributes.position;
    let clear = 0;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = -p.getZ(i);
      if (Math.abs(x - u) < w && Math.abs(z - v) < d && p.getY(i) > ground.height(u, v) + above) clear++;
    }
    expect(clear, site + " at " + x + "," + z).toBeGreaterThan(12);
  }
});

test("the waterline paint stays level under the rising decks of both museum ships", () => {
  const port = waterfront("high");
  const museum = finish(port.prepare({ x: 2843, z: -3460 })).find(m => m.name === "Maritime Museum")!;
  const p = museum.geometry.attributes.position;
  const levels = new Set<number>();
  // Only the two hulls go down to the keel depth of one metre.
  for (let i = 0; i < p.count; i += 3) {
    const a = p.getY(i), b = p.getY(i + 1), c = p.getY(i + 2);
    if (Math.min(a, b, c) === -1) levels.add(Math.round(100 * Math.max(a, b, c)));
  }
  expect([...levels].sort((a, b) => a - b)).toEqual([38, 53]);
});

test("graded terrain joins the hillside above Luna Park without a step", () => {
  const ground = new Ground(chart);
  let worst = 0;
  for (let x = 3590; x < 3900; x += 2) {
    const step = Math.abs(ground.height(x, -1000.05) - ground.height(x, -999.95));
    worst = Math.max(worst, step);
  }
  expect(worst).toBeLessThan(.25);
});

// Fixed replays of close passes. The two head-on meetings start 12 seconds
// out. Check forward motion as well as clearance throughout the recovery.
test.each([
  { helm: "meet", x: 5850, wind: 4.0162, knots: 12.28, start: 1291.47, heading: .7749, offset: .255, speed: 1.352 },
  { helm: "meet", x: -4895, wind: 3.6166, knots: 14.6, start: 150.89, heading: .425, offset: .74, speed: 2.764 },
  { helm: "hold", x: 8824, wind: 4.980307, knots: 9, lap: 1.500184, heading: 1.352358, offset: 2.842, speed: 2.959 },
  { helm: "tack", x: 7540, wind: 4.184397, knots: 11.73, lap: 1.988558, heading: 5.162122, offset: -3.784, speed: 2.888 },
  { helm: "chase", x: 7490, wind: 1.8492, knots: 14.4486, lap: 1.426675, heading: 3.866294, offset: -1.874, speed: 1.976 },
  { helm: "chase", x: 700, wind: .95115, knots: 6.96713, lap: 1.88929, heading: 1.83901, offset: -.908, speed: 2.923 },
])("a yacht gives way smoothly at $x when the player chooses to $helm", (run) => {
  const c = new Reach(reaches.find(([x]) => x === run.x)!);
  const { helm, wind, knots, offset, speed } = run;
  let h = run.heading;
  const pace = (1.34 + .136 * knots) * Math.sqrt(c.scale);
  const start = run.start ?? run.lap * c.length, lead = helm === "meet" ? 12 : 15;
  c.position(0, wind, start + lead * pace, { x: -29000, z: -19000 });
  const player = {
    x: c.east - lead * speed * Math.sin(h) + offset * Math.cos(h),
    z: c.north - lead * speed * Math.cos(h) - offset * Math.sin(h),
  };
  let fastest = 0, yaw = 0, closest = Infinity, forward = Infinity;
  for (let i = 0; i <= 2400; i++) {
    const { east, north, heading } = c;
    c.position(0, wind, start + pace * i / 60, player);
    if (i) {
      fastest = Math.max(fastest, 60 * Math.hypot(c.east - east, c.north - north));
      forward = Math.min(forward, (c.east - east) * Math.sin(c.heading) + (c.north - north) * Math.cos(c.heading));
      yaw = Math.max(yaw, Math.abs(Math.sin((c.heading - heading) / 2)));
    }
    closest = Math.min(closest, Math.hypot(c.east - player.x, c.north - player.z));
    if (helm === "tack" && i % 600 >= 480) h += (Math.floor(i / 600) % 2 ? 1 : -1) * Math.PI / 240;
    if (helm === "chase") {
      const e = Math.atan2(c.east - player.x, c.north - player.z) - h;
      h += Math.max(-.9 / 60, Math.min(.9 / 60, Math.atan2(Math.sin(e), Math.cos(e))));
    }
    player.x += Math.sin(h) * speed / 60;
    player.z += Math.cos(h) * speed / 60;
  }
  expect(fastest).toBeLessThan(6.5);
  expect(forward).toBeGreaterThan(0);
  expect(yaw).toBeLessThan(Math.sin(1.1 * Math.PI / 360));
  expect(closest).toBeGreaterThanOrEqual(2.59 + 5.4 * c.scale);
});

test("the seaplane clears the terrain, bridge flags and surveyed skyline throughout its circuit", () => {
  const { update, plane, period } = flight();
  let clearance = Infinity;
  const eye = { x: 0, z: 0 };
  for (let i = 0; i < 1800; i++) {
    update(eye, period * i / 1800);
    const { x, y, z } = plane.position;
    eye.x = x; eye.z = -z;
    if (chart.distance(x, -z) < 0) clearance = Math.min(clearance, y - chart.elevation(x, -z));
    if ((x - HARBOUR.x) ** 2 + (z + HARBOUR.z) ** 2 < 405 ** 2) clearance = Math.min(clearance, y - 145);
    for (const p of chart.data.towers) if ((x - p.x) ** 2 + (z + p.z) ** 2 < 65 ** 2)
      clearance = Math.min(clearance, y - chart.elevation(p.x, p.z) - p.height);
  }
  expect(clearance).toBeGreaterThan(20);
});
