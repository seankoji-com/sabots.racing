import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, Vector3,
} from "three";
import { MANLY, type Vessel } from "../../harbour/ferries";
import { clamp, radians, type Point } from "../../sim/math";
import { riverCat } from "../craft/rivercat";
import { MeshBuilder, sceneryMaterial } from "../environment/build";
import { toWorld, yawFor, type Quality } from "../frame";
import type { SailWash } from "./sailing";

const GREEN = 0x106c52, DEEP = 0x123a32, CREAM = 0xfff2d5, GOLD = 0xf4b836;
const STEEL = 0xd3cebb, GLASS = 0x193740, TIMBER = 0x936037, BLACK = 0x17211e;
type Height = (x: number, z: number, t: number) => number;

// Double-ended ocean ferry. Waterline origin, -Z the working bow.
function manly(fine: boolean) {
  const b = new MeshBuilder();
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, tone: number, top?: number) =>
    b.box(new Vector3(x, y, z), new Vector3(w, h, l), 0, tone, top);
  const hull = (t: number, side: number, h: number) => {
    const end = Math.pow(Math.abs(t), 5);
    const half = 6.8 * Math.sqrt(1 - end) * (h < 0 ? .84 : 1);
    return new Vector3(half * side, h + .92 * end, 34.5 * t);
  };
  const lines = fine ? 56 : 16;
  const bands = fine ? [[-2, .13, DEEP], [.13, .34, 0x305949], [.34, .44, 0x92a777], [.44, .97, 0x10513e],
    [.97, 2.13, GREEN], [2.13, 2.38, BLACK], [2.38, 2.73, 0x34785a], [2.73, 2.8, STEEL]] :
    [[-2, .18, DEEP], [.18, 2.17, GREEN], [2.17, 2.38, BLACK], [2.38, 2.8, GREEN]];
  for (const side of [-1, 1]) {
    for (let j = 0; j < lines; j++) {
      const u = j * 2 / lines - 1, v = (j + 1) * 2 / lines - 1;
      for (const [from, to, tone] of bands) {
        b.quad(hull(u, side, from), hull(u, side, to), hull(v, side, to), hull(v, side, from), tone);
      }
      if (fine) {
        b.bar(hull(u, side, 2.28), hull(v, side, 2.28), .25, BLACK, .32);
        if (Math.abs(u + v) > 1.3) {
          for (const h of [3.25, 3.76]) b.bar(hull(u, side, h), hull(v, side, h), h > 3.5 ? .084 : .048, STEEL);
          b.bar(hull(u, side, 2.8), hull(u, side, 3.76), .068, STEEL);
        }
      }
      b.quad(hull(u, side, 2.8), hull(v, side, 2.8), hull(v, 0, 2.8), hull(u, 0, 2.8), TIMBER);
    }
    box(0, 4.1, side * 22.4, 9, 3, 5.5, GOLD);
    box(0, 7.1, side * 18.8, 9.6, 3, 5.8, CREAM);
    box(0, 4.56, side * 23, 9.29, 1.26, 4.4, GLASS);
    box(0, 7.48, side * 19.3, 9.87, 1.34, 5, GLASS);
    // Wheelhouse, overhang and tinted glazing at each end.
    box(0, 9.25, side * 18.5, 8, 1.7, 5, GOLD);
    box(0, 10.56, side * 18.5, 8.5, 1.42, 5.3, GLASS);
    box(0, 11.45, side * 18.5, 9, .39, 5.8, CREAM);
    box(0, 5.8, side * 22.3, 11.9, .41, 8.9, CREAM, TIMBER);
    box(0, 8.75, side * 19, 11.1, .47, 6.9, CREAM);
    b.cylinder(new Vector3(0, 8.8, side * 7.5), 1.47, 4.7, GREEN, 12, 1.17);
    b.cylinder(new Vector3(0, 13.45, side * 7.5), 1.2, .73, BLACK, 12);
    b.cylinder(new Vector3(0, 11.45, side * 18.5), .15, 5.3, STEEL);
    if (!fine) continue;
    // Louvred stack caps, equipment lockers and antenna gantries.
    for (const h of [9.3, 9.55, 12.91, 13.18, 13.41])
      b.cylinder(new Vector3(0, h, side * 7.5), h > 12 ? 1.28 : 1.54, .11, DEEP, 12);
    box(0, 9.28, side * 3.2, 3.9, .86, 3.9, STEEL, CREAM);
    box(0, 9.42, side * 11, 4.58, 1.18, 2.5, CREAM);
    box(0, 12.03, side * 18.5, 1.8, .88, .91, CREAM);
    box(0, 13.05, side * 18.5, 4.5, .18, .24, CREAM);
    box(0, 14.37, side * 18.5, 3.2, .17, .2, CREAM);
    b.cylinder(new Vector3(0, 16.69, side * 18.5), .19, .22, 0xfff9db);
    for (let j = -3; j <= 3; j++) {
      box(j * 1.28, 10.54, side * 21.18, .12, 1.6, .16, CREAM);
      box(j * 1.5, 7.48, side * 21.86, .14, 1.46, .19, GOLD);
      box(j * 1.45, 4.58, side * 25.24, .14, 1.46, .18, CREAM);
    }
    box(0, 3.63, side * 25.86, 10.6, .11, .12, TIMBER);
    box(0, 6.9, side * 22.08, 10.5, .19, .11, GOLD);
    box(0, 9.89, side * 21.28, 8.68, .16, .19, GREEN);
    for (let i = 0; i < 3; i++) {
      const z = side * (26.95 + i * 1.58), y = 3.3 + i * .15;
      box(0, y, z, 6.52, .27, .7, 0x906944);
      box(0, y + .39, z - side * .26, 6.48, .64, .14, 0xab7954);
    }
    for (const x of [-1, 1]) {
      b.bar(new Vector3(x * 2.8, 11.54, side * 18.5), new Vector3(0, 15.6, side * 18.5), .055, STEEL);
      box(x * 2.13, 13.55, side * 18.5, .09, 1.08, .1, STEEL);
      box(x * 4.26, 10.58, side * 18.5, .21, 1.55, .17, CREAM);
      for (const z of [16, 17.3, 19.7, 21]) box(x * 4.29, 10.58, side * z, .15, 1.54, .14, CREAM);
      for (const z of [18.3, 19.8, 21.4]) box(x * 5, 7.4, side * z, .14, 1.54, .14, GOLD);
      for (const z of [21.4, 22.9, 24.6]) box(x * 4.7, 4.5, side * z, .14, 1.56, .14, CREAM);
      box(x * 5.88, 4.37, side * 25.84, .17, 2.59, .17, CREAM);
      // Slab fenders stand proud of the rubbing strake. They shorten
      // toward the ends as the deck sweeps up.
      for (const z of [4.4, 13.6, 21.2, 25.5]) {
        const p = hull(side * z / 34.5, x, 2.85);
        box(p.x, p.y, p.z, .53, 4, .75, BLACK);
        box(p.x + .28 * x, p.y, p.z, .11, 3.5, .42, 0x38433f);
        box(p.x, p.y + 2.02, p.z, .58, .15, .85, STEEL);
      }
      // Liferaft canisters on the top deck and life rings on each rail.
      for (const z of [3.3, 5.1, 6.9, 8.7, 10.5, 12.3]) {
        box(x * 4.36, 9.42, side * z, 1.46, .88, 1.36, 0xe2e1d8, CREAM);
        box(x * 4.36, 9.42, side * z, 1.51, .93, .12, STEEL);
      }
      for (const z of [2, 9, 15, 20]) {
        const y = z === 15 || z === 2 ? 6.72 : 3.87;
        const at = (i: number) => new Vector3(x * 6.62, y + .39 * Math.sin(i * Math.PI / 6), side * z + .39 * Math.cos(i * Math.PI / 6));
        for (let k = 0; k < 12; k++) b.bar(at(k), at(k + 1), .176, k % 3 ? 0xef5226 : CREAM);
      }
    }
  }
  for (let k = 0; k <= 1; k++) {
    const y = 2.8 + k * 2.96, w = 11.8 - 1.4 * k, l = 41 - k * 6;
    box(0, y + 1.43, 0, w, 2.85, l, CREAM);
    box(0, y + 1.79, 0, w + .13, 1.32, l + .14, GLASS);
    box(0, y + 1.01, 0, w + .14, .26, l, GOLD);
    box(0, y + 2.56, 0, w + .16, .22, l, GREEN);
    box(0, y + 2.91, 0, w + 1.62, .36, l + 3.1, CREAM, k ? CREAM : TIMBER);
    for (const side of [-1, 1]) {
      box(side * 6.49, y + .36, 0, .18, .73, l + 6, k ? GOLD : GREEN);
      box(side * 6.49, y + .93, 0, .09, .082, l + 6, STEEL);
      box(side * 6.49, y + 1.19, 0, .13, .13, l + 6, TIMBER);
      box(side * (w * .5 + .78), y + 2.69, 0, .145, .22, l + 3, GOLD);
      if (!fine) continue;
      for (let j = -12; j <= 12; j++) {
        box(side * (w * .5 + .094), y + 1.81, j * (l / 24), .12, 1.48, .19, CREAM);
        box(side * 6.41, y + 1.5, j * (l / 23), .11, 2.95, .12, CREAM);
        if (j === 12) break;
        const z = (j + .5) * l / 24;
        // Vary reflections in the panes, fading to dark under the eaves.
        const pane = [0x324f59, 0x43636b, 0x24414b, 0x264455, 0x53737d][(j + 12 + k) % 5];
        box(side * (w * .5 + .069), y + 1.58, z, .029, .78, l / 24 - .19, pane);
        box(side * (w * .5 + .069), y + 2, z, .044, .072, l / 24, STEEL);
      }
    }
  }
  const geometry = b.build();
  geometry.scale(MANLY.beam / 6.8, 1, MANLY.stern / 34.5);
  return new Mesh(geometry, sceneryMaterial({ doubleSided: true }));
}

function catamaran() {
  const b = new MeshBuilder();
  for (const side of [-1, 1]) {
    b.box(new Vector3(side * 2.18, .24, 0), new Vector3(1.3, 1.82, 18.86), 0, GREEN);
  }
  const cabin = (y: number, z: number, w: number, h: number, d: number, tone: number) =>
    b.box(new Vector3(0, y, z), new Vector3(w, h, d), 0, tone);
  cabin(1.15, .31, 5.6, .44, 16.9, GREEN);
  cabin(2, -.5, 4.9, 1.66, 13.7, GOLD);
  cabin(2.39, -.5, 5.02, 1.08, 13.85, GLASS);
  cabin(3.02, -.5, 5.5, .37, 14.3, CREAM);
  cabin(3.97, -4.5, 3.35, 1.82, 3.3, GREEN);
  cabin(4.3, -4.6, 3.55, .94, 3.34, GLASS);
  cabin(4.95, -4.5, 3.76, .33, 3.5, CREAM);
  return new Mesh(b.build(), sceneryMaterial());
}

/** Across open water the detailed, displaced wake gives way to a few
 * translucent streaks, following the very same stern history. */
function wakeTrails(quality: Quality) {
  const geometry = new BufferGeometry();
  const sections = quality === "high" ? 36 : 18;
  const drops = quality === "high" ? 86 : 30;
  // Short, translucent feathers at the shoulders of nearby sailing
  // boats. Share the ferry buffer, shader and single transparent draw.
  const waterline = [[4.2, .02, 0], [3.04, .39, .8], [1.71, .8, .58], [-.1, 1.14, .33],
    [-3.6, 1.27, .17], [-5.4, 1.68, .29], [-8.5, 2.37, 0]];
  const sails = 12 * (waterline.length - 1) * 2 * 6;
  const limit = sails + 17 * (3 * 21 * 6 + 2 * (sections * 12 + drops * 3));
  const positions = new BufferAttribute(new Float32Array(limit * 3), 3).setUsage(DynamicDrawUsage);
  const colours = new BufferAttribute(new Float32Array(limit * 4), 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colours);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    side: DoubleSide, transparent: true, vertexColors: true, depthWrite: false, forceSinglePass: true,
  }));
  mesh.frustumCulled = false;
  mesh.userData.noReflect = true;
  mesh.name = "harbour-wake";
  let count = 0;
  // The sailing fleet writes first. Leave all the ferry slots free.
  const sailWash: SailWash = (course, time, height, pitch, strength) => {
    if (count >= sails) return;
    const { east, north, heading, scale } = course;
    const dx = Math.sin(heading), dz = Math.cos(heading);
    const point = (i: number, side: number, outside: boolean) => {
      const [s, beam, foam] = waterline[i];
      const ripple = .84 + .16 * Math.sin(s * 3.5 - time * 6 + side);
      const x = s * scale, w = side * (beam + (outside ? (.34 + i * .145) * ripple : -.08)) * scale;
      const y = (height + x * pitch) * Math.min(1, (s + 8.5) * .2) + .039 + (outside ? 0 : foam * scale * .14);
      positions.setXYZ(count, east + dx * x + dz * w, y, -north - dz * x + dx * w);
      colours.setXYZW(count++, .71, .93, .96, outside ? 0 : strength * foam * ripple);
    };
    for (const side of [-1, 1]) for (let j = 1; j < waterline.length; j++) {
      point(j - 1, side, false); point(j, side, false); point(j - 1, side, true);
      point(j, side, false); point(j, side, true); point(j - 1, side, true);
    }
  };
  // One folding, torn sheet each side of the stem. At the shoulder it
  // spills out and breaks up, leaving streaks of foam down the hull.
  const strip = new Float32Array((sections + 1) * 4);
  function spray(v: Vessel, range: number, time: number, y: number, pitch: number, dx: number, dz: number) {
    const way = clamp((v.speed - .8) / 6.5, 0, 1);
    const strength = way * clamp((490 - range) / 200, 0, 1);
    if (strength < .01) return;
    const ferry = v.service === "F1";
    const scale = ferry ? 1 : .62;
    const beamAt = (u: number) => ferry ? v.beam * Math.sqrt(1 - Math.abs(1 - u) ** 5)
      : 2.2 + .64 * Math.sin(Math.min(1, u / .68) * Math.PI * .5);
    const point = (along: number, across: number, high: number, opacity: number) => {
      positions.setXYZ(count, v.x + dx * along + dz * across, y + pitch * along + high, -v.z - dz * along + dx * across);
      colours.setXYZW(count++, .78, .96, .98, strength * opacity);
    };
    for (const side of [-1, 1]) {
      for (let j = 0; j <= sections; j++) {
        const u = 1.8 * (j / sections) ** 1.65;
        const k = j * 4;
        const travel = u * v.stern - v.speed * time;
        const breakUp = .78 + .17 * Math.sin(travel * 1.87 + side) + .12 * Math.cos(travel * 3.81);
        strip[k] = (1 - u) * v.stern;
        strip[k + 1] = beamAt(u);
        strip[k + 2] = (1 - u / 1.8) * breakUp;
        strip[k + 3] = scale * way * strip[k + 2] * (1.38 * Math.exp(-u * 4.7) + .16);
      }
      const station = (j: number, edge: number) => {
        const k = j * 4, foam = strip[k + 2], crest = strip[k + 3];
        const off = edge < 0 ? -.27 : edge ? (.62 + 2.8 * foam) * way : .14 + .72 * crest;
        const level = edge < 0 ? -.18 : edge ? .08 : crest;
        point(strip[k], side * (strip[k + 1] + off), level, edge ? 0 : foam);
      };
      for (let j = 0; j < sections; j++) {
        for (const edge of [-1, 1]) {
          station(j, 0); station(j, edge); station(j + 1, 0);
          station(j + 1, 0); station(j, edge); station(j + 1, edge);
        }
      }
      if (range > 230) continue;
      // The launch point travels with the stem. Water flies outwards,
      // loses forward way and falls back to the surface under gravity.
      for (let i = 0; i < drops; i++) {
        const seed = i * 37.43 + side * 16.77;
        const phase = (time * (1.28 + .25 * Math.cos(seed)) + (i + 1) * .618034) % 1;
        const u = .17 + .155 * Math.sin(seed * 1.85);
        const velocity = (3.83 + 1.06 * Math.sin(seed)) * Math.sqrt(way * scale);
        const age = phase * 2 * velocity / 9.81;
        const across = beamAt(u) + age * way * (3.78 + 1.37 * Math.cos(seed * 2.78));
        const level = .19 * way + age * (velocity - 4.905 * age);
        const along = (1 - u) * v.stern - age * v.speed * .66;
        const width = scale * (.12 + .11 * Math.sin(seed + .63));
        const opacity = (1 - phase) * clamp((230 - range) / 100, 0, 1);
        point(along + width, side * across, level - width * .37, opacity);
        point(along - width, side * (across + width), level, opacity * .61);
        point(along, side * across, level + width, opacity * .24);
      }
    }
  }
  function draw(v: Vessel, eye: Point) {
    const { wake } = v;
    for (let j = 1; j < wake.length; j++) {
      const a = wake[j - 1], b = wake[j];
      if (!a.strength && !b.strength) continue;
      const dx = a.x - b.x, dz = a.z - b.z;
      const len = Math.hypot(dx, dz);
      if (len < .1) continue;
      for (const side of [-1, 0, 1]) {
        if (!side && !a.foam && !b.foam) continue;
        const point = (p: typeof a, dir: number) => {
          const across = side * p.width + dir * (side ? 1.1 : v.beam * .86 + p.width * .17);
          const x = p.x + dz * across / len, z = p.z - dx * across / len;
          const opacity = (side ? p.strength * .43 : p.foam * .63) * clamp((Math.hypot(eye.x - x, eye.z - z) - 64) / 52, 0, 1);
          positions.setXYZ(count, x, .04 + .12 * p.strength * Math.abs(side), -z);
          colours.setXYZW(count++, .72, .93, .93, opacity);
        };
        point(a, -1); point(b, -1); point(a, 1);
        point(b, -1); point(b, 1); point(a, 1);
      }
    }
  }
  return {
    mesh, draw, spray, sailWash,
    finish() {
      geometry.setDrawRange(0, count);
      mesh.visible = count > 0;
      if (count) {
        for (const attr of [positions, colours]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, count * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
      count = 0;
    },
  };
}

export function harbourTraffic(quality: Quality) {
  const group = new Group();
  const trails = wakeTrails(quality);
  group.add(trails.mesh);
  const near = { ferry: manly(true), cat: riverCat() };
  const far = { ferry: manly(false), cat: catamaran() };
  const fleet: Group[] = [];
  return {
    group, sailWash: trails.sailWash,
    update(vessels: readonly Vessel[], eye: Point, time: number, height: Height) {
      for (const [i, v] of vessels.entries()) {
        const type = v.service === "F1" ? "ferry" : "cat";
        if (!fleet[i]) {
          const model = new Group();
          model.add(far[type].clone(), near[type].clone());
          model.name = "ferry-" + v.service;
          fleet.push(model);
          group.add(model);
        }
        const ship = fleet[i], d = Math.hypot(eye.x - v.x, eye.z - v.z);
        ship.visible = d < (quality === "high" ? 3900 : 2900);
        if (!ship.visible) continue;
        const fine = d < (quality === "high" ? 275 : 145) * (type === "ferry" ? 2.6 : 1);
        ship.children[0].visible = !fine;
        ship.children[1].visible = fine;
        const a = radians(v.heading), dx = Math.sin(a), dz = Math.cos(a);
        let pitch = 0, heel = 0, y = 0;
        if (d < 226) {
          // Sample the long-wave heave at the quarters. Resolve a slope
          // over the vessel's length, not a dinghy-sized patch of chop.
          const h = v.stern * .66, w = v.beam * .81;
          const bow = height(v.x + h * dx, v.z + h * dz, time);
          const aft = height(v.x - h * dx, v.z - h * dz, time);
          y = (bow + aft + 2 * height(v.x, v.z, time)) * .25;
          pitch = (bow - aft) * .5 / h;
          heel = (height(v.x + dz * w, v.z - dx * w, time) - height(v.x - dz * w, v.z + dx * w, time)) * .25 / w;
        }
        toWorld(v.x, v.z, y, ship.position);
        ship.rotation.set(pitch, yawFor(v.heading), heel, "YXZ");
        if (d < 490) trails.spray(v, d, time, y, pitch, dx, dz);
        if (d < 1430) {
          if (d > 370) v.soundWake();
          trails.draw(v, eye);
        }
      }
      trails.finish();
    },
  };
}
