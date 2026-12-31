import { crc32 } from "node:zlib";
import { expect, test } from "vitest";
import { CLUB, readChart } from "../src/harbour/chart";
import { locality, places } from "../src/harbour/navigation";
import { launchVoyage } from "../src/harbour/voyage";
import { BREEZES, exposureAt, Sea } from "../src/harbour/weather";
import { createChop } from "../src/render/water/surface";
import { difference, distance, unit } from "../src/sim/math";
import { swing } from "../src/sim/mooring";
import { applyEvent, createRace, stepRace, TICK, TICK_RATE } from "../src/sim/race";
import { chart, chartBytes, outing } from "./fixtures/harbour";

test("a corrupt chart or incomplete service cannot start a voyage", () => {
  expect(() => readChart(new ArrayBuffer(8))).toThrow(/missing header/);
  expect(() => readChart(chartBytes.slice(0, -13).buffer)).toThrow(/damaged chart/);
  const damaged = chartBytes.slice();
  damaged[damaged.length - 410] ^= 1;
  expect(() => readChart(damaged.buffer)).toThrow(/damaged chart/);
  // Also exercise structural checks on an otherwise intact pack.
  const corrupt = (edit: (data: typeof chart.data) => void) => {
    const data = structuredClone(chart.data);
    edit(data);
    const json = new TextEncoder().encode(JSON.stringify(data));
    const old = new DataView(chartBytes.buffer).getUint32(4, true);
    const bytes = new Uint8Array(chartBytes.length + json.length - old);
    bytes.set(chartBytes.subarray(0, 12));
    bytes.set(json, 12);
    bytes.set(chartBytes.subarray(12 + old), 12 + json.length);
    const header = new DataView(bytes.buffer);
    header.setUint32(4, json.length, true);
    header.setUint32(8, crc32(bytes.subarray(12)), true);
    return () => readChart(bytes.buffer);
  };
  expect(corrupt(d => { d.routes[1].id = "F1"; })).toThrow(/features/);
  expect(corrupt(d => { d.routes[0].points = [1, 1, 1, 1]; })).toThrow(/features/);
  expect(corrupt(d => { d.moorings[0] = [0, 0, 1]; })).toThrow(/features/);
  expect(corrupt(d => { d.piers[0][2] = -900; })).toThrow(/features/);
  expect(corrupt(d => { d.towers[1].outline.pop(); })).toThrow(/features/);
  expect(corrupt(d => { d.yachts[0].length = 0; })).toThrow(/features/);
  expect(corrupt(d => { d.ocean.shift(); d.ocean.shift(); })).toThrow(/entrance/);
  expect(corrupt(d => { d.heads.reverse(); })).toThrow(/features/);
});

test("water labels fall in their channels, including the western arm and Lane Cove", () => {
  for (const [name, x, z] of places) {
    if (/ (Bay|River|Harbour|Cove|Quay)$/.test(name)) {
      expect(chart.distance(x, z), name).toBeGreaterThan(2.6);
    }
  }
  expect(locality({ x: -8142, z: 1097 })).toBe("Homebush Bay");
  expect(locality({ x: -2395, z: 3490 })).toBe("Lane Cove River");
  expect(locality({ x: 7360, z: -890 })).toBe("Chowder Bay");
});

test("voids in the shore elevations leave no isolated peaks or windbreaks", () => {
  // Former 255 m spikes around Balmoral, Parramatta River and Balls Head.
  expect(chart.elevation(8016, 2896)).toBeLessThan(16);
  expect(chart.elevation(-4976, 48)).toBeLessThan(16);
  expect(chart.elevation(2288, -144)).toBeLessThan(32);
  // Preserve the real escarpment on North Head.
  expect(chart.elevation(11520, 2340)).toBeGreaterThan(80);
});

test("the skyline retains mapped outlines with every glass panel facing out of its building", () => {
  expect(chart.data.towers.length).toBeGreaterThan(400);
  for (const { outline } of chart.data.towers) {
    let area = 0;
    for (let i = 0; i < outline.length; i += 2) {
      const j = (i + 2) % outline.length;
      area += outline[i] * outline[j + 1] - outline[i + 1] * outline[j];
    }
    expect(area).toBeGreaterThan(0);
  }
  expect(chart.data.towers.some(t => t.glass && t.outline.length > 20 && t.height > 200)).toBe(true);
});

test("the buoy stays put while its yacht swings in both the club and the outer bays", () => {
  const { voyage } = outing();
  const { berths } = voyage;
  for (const inRiver of [true, false]) {
    const b = berths.boats.find(b => (Math.hypot(b.x, b.z) < 800) === inRiver && b.length > 10)!;
    const hull = swing(b, berths.time, berths.from);
    expect(distance(b.x, b.z, hull)).toBeCloseTo(b.length * .9);
    expect(berths.clearance(hull.x, hull.z)).toBeLessThan(-1);
    expect(berths.clearance(b.x, b.z)).toBeGreaterThan(1);
    berths.from += 180;
    berths.time += 42;
    const other = swing(b, berths.time, berths.from);
    expect(berths.clearance(hull.x, hull.z)).toBeGreaterThan(1);
    expect(berths.clearance(other.x, other.z)).toBeLessThan(-1);
  }
});

test("a yacht swinging onto a waiting dinghy eases her aside instead of passing through", () => {
  const { voyage, boat } = outing();
  const { berths } = voyage;
  const yacht = berths.boats.find(b => b.length > 12 && chart.distance(b.x, b.z) > 60)!;
  // Lie where the hull will be a little further round her swing.
  const ahead = swing(yacht, 0, berths.from + 25);
  Object.assign(boat, { x: ahead.x, z: ahead.z });
  berths.time = 0;
  const start = berths.from;
  while (berths.clearance(boat.x, boat.z) < 1.4) berths.from -= 1;
  const swept = start + 25 - berths.from;
  expect(swept).toBeLessThan(90);
  let furthest = 0;
  // Two degrees a second, about as fast as a moored yacht sheers.
  for (let tick = 1; tick <= swept * 30; tick++) {
    berths.from += 1 / 30;
    const previous = { x: boat.x, z: boat.z };
    voyage.coast(boat, previous, tick);
    expect(berths.clearance(boat.x, boat.z)).toBeGreaterThan(1.33);
    furthest = Math.max(furthest, distance(previous.x, previous.z, boat));
  }
  expect(berths.clearance(ahead.x, ahead.z)).toBeLessThan(0);
  expect(furthest).toBeLessThan(.021);
  expect(voyage.metres).toBe(0);
});

test("a yacht swinging between a dinghy and the open bay never leaves her stuck on the bank", () => {
  // Off Middle Harbour a 12.6 m yacht's stern sweeps within four metres of the shore.
  const { state, voyage, boat } = outing(175, 9);
  const { berths } = voyage;
  const at = { x: 4771.289325331938, z: 3570.434836410578 };
  state.tick = 840;
  voyage.sea.update(chart, at, 14, 100);
  Object.assign(boat, at, { heading: 350, speed: 0 });
  berths.from = voyage.sea.from;
  let touched = false;
  // She lies there while the yacht comes down on her.
  for (let i = 0; i < 12 * TICK_RATE; i++) {
    berths.time = ++state.tick * TICK;
    voyage.coast(boat, { x: boat.x, z: boat.z }, state.tick);
    touched ||= berths.clearance(boat.x, boat.z) < 1.35;
    expect(chart.distance(boat.x, boat.z)).toBeGreaterThanOrEqual(2.6);
  }
  expect(touched).toBe(true);
  for (let i = 0; i < 90 * TICK_RATE; i++) stepRace(state);
  expect(distance(at.x, at.z, boat)).toBeGreaterThan(8);
});

test.each([.05, .35, 1.2])("a dinghy %s m too far into the shallows can still sail out", depth => {
  const { state, voyage, boat } = outing(175, 9);
  const at = { x: 4771.29, z: 3570.43 };
  // Down the slope of the distance chart, straight at the bank.
  const e = chart.distance(at.x - .5, at.z) - chart.distance(at.x + .5, at.z);
  const n = chart.distance(at.x, at.z - .5) - chart.distance(at.x, at.z + .5), slope = Math.hypot(e, n);
  while (chart.distance(at.x, at.z) > 2.6 - depth) { at.x += .01 * e / slope; at.z += .01 * n / slope; }
  voyage.berths.boats.length = 0;
  voyage.sea.update(chart, at, 0, 100);
  Object.assign(boat, at, { heading: 350, speed: .32 });
  for (let i = 0; i < 60 * TICK_RATE; i++) stepRace(state);
  expect(chart.distance(boat.x, boat.z)).toBeGreaterThan(2.6);
  expect(distance(at.x, at.z, boat)).toBeGreaterThan(8);
});

test("the club connects to the branches and both sides of the main channel, with no escape at map edges",
  { timeout: 45000 }, () => {
    const { voyage } = outing();
    const { west, east, south, north } = chart.data.extent;
    const width = (east - west) / 4, height = (north - south) / 4;
    const index = (x: number, z: number) => Math.floor((z - south) / 4) * width + Math.floor((x - west) / 4);
    const flags = new Uint8Array(width * height);
    // A circular frontier avoids storing the entire connected component twice.
    const queue = new Uint32Array(1 << 16);
    let first = 0, last = 0;
    const visit = (k: number) => {
      if (flags[k]) return;
      flags[k] = 1;
      const x = west + k % width * 4 + 2, z = south + Math.floor(k / width) * 4 + 2;
      if (chart.distance(x, z) < 2.6 || chart.entrance(x, z) < 2 || voyage.berths.clearance(x, z) < 1.35) return;
      if (x <= west + 8 || x >= east - 8 || z <= south + 8 || z >= north - 8 || x > 12100)
        throw Error("Open water leaked outside the harbour at " + [x, z]);
      if (last - first >= queue.length) throw Error("Flood frontier overflow");
      flags[k] = 2;
      queue[last++ % queue.length] = k;
    };
    visit(index(CLUB.x, CLUB.z));
    while (first < last) {
      const k = queue[first++ % queue.length];
      visit(k - 1); visit(k + 1); visit(k - width); visit(k + width);
    }
    const stops = {
      Parramatta: [-15874, 2894], Gladesville: [-1978, -534], "Upper Lane Cove": [-2614, 2670],
      "Darling Harbour": [2698, -3142], "Harbour Bridge": [3754, -1674], "Iron Cove": [-1210, -3070],
      "Double Bay": [6970, -3530], "Watsons Bay": [9758, -718], Manly: [10530, 4010],
      "The Spit": [7390, 4086], "Middle Harbour": [5558, 7214], "Sydney Heads": [10986, 898],
    };
    for (const [place, [x, z]] of Object.entries(stops)) expect(flags[index(x, z)], place).toBe(2);
    expect(last).toBeGreaterThan(3_000_000);
    for (const [x, z] of [[10335, 467], [11800, 1230], [13500, 0]]) {
      expect(chart.distance(x, z)).toBeGreaterThan(20);
      expect(flags[index(x, z)]).not.toBe(2);
    }
    expect(chart.distance(4185, -2212)).toBeLessThan(0);
    expect(chart.distance(5150, -1965)).toBeLessThan(0);
  });

test("landmark launches have room for the hull, swinging moorings and departing ferries", () => {
  const { voyage } = outing();
  for (const [name, x, z] of places.slice(1)) {
    expect(chart.distance(x, z), name).toBeGreaterThan(15);
    expect(voyage.berths.clearance(x, z), name).toBeGreaterThan(5);
    expect(voyage.vessels.every(v => distance(x, z, v) > v.stern + 45), name).toBe(true);
  }
});

test("the club is the default launch point at every wind preset, separate from the racing fleet", () => {
  for (const [i, { from }] of BREEZES.entries()) {
    const { state, boat, voyage } = outing(from, [5, 9, 14][i]);
    expect(boat).toMatchObject(CLUB);
    expect(voyage.track).toEqual([CLUB]);
    expect(voyage.metres).toBe(0);
    expect(boat.speed).toBeGreaterThan(0);
    expect(Math.abs(difference(boat.heading, boat.from))).toBeGreaterThan(47);
    expect(state.rivals).toHaveLength(0);
    expect(state.countdown).toBe(0);
    expect(state.series).toBeNull();
    expect(JSON.stringify(voyage).length).toBeLessThan(80000);
  }
  const race = createRace({ startMode: "club" });
  expect(() => launchVoyage(race, chart, 175)).toThrow(/Free sail/);
  expect(race.voyage).toBeUndefined();
  expect(createRace({ assistance: "fun", freeWind: 11 }).voyage).toBeUndefined();
});

test("the track retains the start and cumulative distance when a day on the water fills the chart", () => {
  const { boat, voyage } = outing();
  const leg = 15;
  for (let i = 1; i <= 4096; i++) {
    // Repeated short reaches in the same clear patch of river.
    const previous = { x: boat.x, z: boat.z };
    boat.x = CLUB.x + (i % 2) * leg;
    boat.z = CLUB.z - leg;
    voyage.coast(boat, previous, i * 600);
  }
  expect(voyage.track).toHaveLength(2049);
  expect(voyage.track[0]).toEqual(CLUB);
  expect(voyage.track.at(-1)).toEqual({ x: CLUB.x, z: CLUB.z - leg });
  expect(voyage.metres).toBeCloseTo(leg * (4095 + Math.SQRT2));
});

test("the entrance turns the boat in place and leaves the Tasman visible beyond the two heads", () => {
  const { state, boat, voyage } = outing(30);
  const [x, z, endX, endZ] = chart.data.heads;
  const len = Math.hypot(endX - x, endZ - z), nx = (z - endZ) / len, nz = (endX - x) / len;
  for (const t of [.08, .5, .93]) {
    const e = x + t * (endX - x), n = z + t * (endZ - z);
    expect(chart.distance(e, n)).toBeGreaterThan(20);
    expect(chart.entrance(e, n)).toBeCloseTo(0);
    expect(chart.entrance(e - nx * 20, n - nz * 20)).toBeCloseTo(-20);
  }
  const middle = { x: (x + endX) / 2, z: (z + endZ) / 2 };
  Object.assign(boat, { x: middle.x + 2.005 * nx, z: middle.z + 2.005 * nz, heading: 151, speed: 2 });
  const before = { x: boat.x, z: boat.z };
  stepRace(state);
  expect(state.announcement).toContain("Sydney Heads");
  expect(distance(before.x, before.z, boat)).toBeLessThan(.05);
  expect(chart.entrance(boat.x, boat.z)).toBeGreaterThanOrEqual(2);
  const heading = unit(boat.heading);
  expect(heading.x * nx + heading.z * nz).toBeGreaterThan(.35);
  for (let i = 0; i < 5 * TICK_RATE; i++) stepRace(state);
  expect(chart.entrance(boat.x, boat.z)).toBeGreaterThan(4);
  expect(voyage.metres).toBeLessThan(30);
});

test("a grounding, a wharf and a capsize cannot reset the outing to the river course", () => {
  const { state, boat, voyage } = outing();
  const approach = (clearance: (x: number, z: number) => number, z: number, start: number, min: number) => {
    let x = start;
    while (clearance(x, z) > min && x < start + 450) x += .04;
    expect(x).toBeLessThan(start + 450);
    Object.assign(boat, { x, z, heading: 90, speed: 2 });
    const message = voyage.coast(boat, { x: x - .04, z }, state.tick += 180);
    expect(boat.x).toBeCloseTo(x - .04);
    expect(boat.z).toBe(z);
    expect(boat.heading).not.toBe(90);
    return message;
  };
  expect(approach((x, z) => chart.distance(x, z), -2212, 4113, 2.6)).toContain("Shallows");
  expect(approach((x, z) => voyage.berths.clearance(x, z), 126, -75, 1.35)).toContain("moorings");
  Object.assign(boat, { x: 10058, z: 786, recover: 1.85, heel: -85, speed: .1 });
  for (let i = 0; i < 2 * TICK_RATE; i++) stepRace(state);
  expect(boat.recover).toBeLessThanOrEqual(0);
  expect(distance(10058, 786, boat)).toBeLessThan(.5);
  expect(boat.speed).toBeGreaterThan(.5);
  expect(state.mode).toBe("sailing");
});

// Glancing contacts observed while sailing. Turning the bow alone can
// still cancel every subsequent step into a narrow pontoon or a bank.
test.each([
  ["the club", 5, 175, -54.6, 119.6, 290],
  ["Lane Cove River", 14, 275, 297.6, 12.8, 100],
  ["Darling Harbour", 5, 30, 2785.2, -3473.2, 180],
  ["Manly", 14, 275, 10617.8, 3781.4, 90],
  ["Circular Quay", 5, 30, 3890.6, -2587.2, 250],
] as const)("the helm gets clear of %s without a tow", (_, knots, from, x, z, heading) => {
  const { state, voyage, boat } = outing(from, knots);
  Object.assign(boat, { x, z, heading, speed: .32 });
  voyage.sea.update(chart, boat, 0, 100);
  applyEvent(state, { type: "down", tick: 0, key: "ArrowLeft" });
  let longestStep = 0;
  for (let i = 0; i < 60 * TICK_RATE && distance(x, z, boat) < 8; i++) {
    const east = boat.x, north = boat.z;
    stepRace(state);
    longestStep = Math.max(longestStep, distance(east, north, boat));
  }
  expect(distance(x, z, boat)).toBeGreaterThanOrEqual(8);
  expect(longestStep).toBeLessThan(.13);
  expect(state.voyage).toBe(voyage);
});

test("topography, fetch and the entrance change the sea and local wind, independent of assistance", () => {
  const open = { x: 10058, z: 786 }, lee = { x: 7390, z: 4086 };
  const a = exposureAt(chart, open, 30), b = exposureAt(chart, lee, 30);
  expect(a.fetch).toBeGreaterThan(1000);
  expect(b.fetch).toBeLessThan(100);
  expect(a.swell).toBeGreaterThan(.8);
  expect(b.swell).toBe(0);
  expect(b.lee).toBeGreaterThan(.7);
  const outer = new Sea(chart, open, 30, 14), sheltered = new Sea(chart, lee, 30, 14);
  expect(outer.speed).toBeGreaterThan(sheltered.speed * 1.25);
  expect(outer.chop).toBeGreaterThan(sheltered.chop);
  const { state, voyage, boat } = outing(275, 9);
  const seed = voyage.sea.from;
  for (const assistance of ["expert", "club", "fun"] as const) {
    applyEvent(state, { type: "assist", assistance, tick: state.tick });
    for (let i = 0; i < 60; i++) stepRace(state);
    expect(state.wind.speed).toBe(9);
    expect(boat.from).toBe(voyage.sea.from);
    expect(Math.abs(difference(boat.from, 275))).toBeLessThan(20);
    expect(Boolean(state.gusts)).toBe(assistance === "expert");
    if (assistance !== "expert") expect(boat.wind).toBeCloseTo(voyage.sea.speed);
  }
  expect(boat.from).not.toBe(seed);
});

test("the hull and both graphics levels use the same travelling wave phases after hours at sea", () => {
  const p = { x: 10058, z: 786 }, time = 16418 * 60 * TICK;
  const sea = new Sea(chart, p, 175, 14);
  const expected = sea.waves.reduce((sum, w) =>
    sum + w.amplitude * Math.sin(w.x * p.x + w.z * p.z + w.phase - w.omega * time), 0);
  for (const quality of ["high", "low"] as const) {
    const chop = createChop(quality);
    chop.centre.set(p.x, 0, -p.z);
    chop.setWind(175, 0);
    chop.setSea(sea, time);
    const shader = chop.trains.reduce((sum, w) => sum + w.w * Math.sin(w.x * p.x - w.y * p.z + w.z), 0);
    expect(chop.heightAt(p.x, p.z, time)).toBeCloseTo(expected, 8);
    expect(shader).toBeCloseTo(expected, 8);
    const fore = (chop.heightAt(p.x, p.z + .9, time) - chop.heightAt(p.x, p.z - .9, time)) / 1.8;
    expect(chop.slopeAt(p.x, p.z, 0, time).fore).toBeCloseTo(fore, 7);
    chop.setSea(undefined, 0);
    expect(chop.heightAt(0, 0, 0)).toBe(0);
    expect(chop.trains.every(w => w.w === 0)).toBe(true);
  }
});
