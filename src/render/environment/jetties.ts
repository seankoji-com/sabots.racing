// Private jetties, pontoons and mooring piles from the mapped piers, added to the shared
// waterfront mesh. Fixed jetties stand on timber piles; floating pontoons ride low between tall
// black piles with white caps, as along the Hunters Hill and Woolwich foreshore.
import { angler } from "./waterside";
import { Matrix4, ShapeUtils, Vector2, Vector3 } from "three";
import type { Quality } from "../frame";
import type { MeshBuilder } from "./build";
import { hash, type EnvironmentData } from "./data";

const DECK = 0x8f887a;
const DECK_EDGE = 0x554c42;
const PLANKS = [0x998a76, 0x998e7f, 0x8f8576, 0x9b9183, 0x877c6e];
const TIMBER_PILE = 0x54493c;
const PONTOON = 0xc9ccc6;
const PONTOON_TOP = 0x9a9d98;
const BLACK_PILE = 0x26282a;
const CAP = 0xe9ebe6;

const DECK_HEIGHT = 1.35;
const PONTOON_HEIGHT = 0.38;

function deckPolygon(builder: MeshBuilder, ring: Vector2[], top: number, thickness: number, topColour: number, sideColour: number) {
  const up = new Vector3(0, 1, 0);
  const at = (p: Vector2, y: number) => new Vector3(p.x, y, -p.y);
  for (const [a, b, c] of ShapeUtils.triangulateShape(ring, [])) {
    builder.tri(at(ring[a], top), at(ring[b], top), at(ring[c], top), topColour, up);
  }
  const centre = ring.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(ring.length);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    const out = new Vector3((a.x + b.x) / 2 - centre.x, 0, -((a.y + b.y) / 2 - centre.y));
    builder.quad(at(a, top - thickness), at(b, top - thickness), at(b, top), at(a, top), sideColour, out);
  }
}

/** A timber pile from the river bed to above the deck. */
function pile(builder: MeshBuilder, x: number, z: number, top: number, floating: boolean) {
  const base = new Vector3(x, -1.2, -z);
  builder.piles.push({ x, z: -z, radius: floating ? 0.16 : 0.14 });
  if (floating) {
    builder.cylinder(base, 0.16, top + 1.2, BLACK_PILE, 6);
    builder.cylinder(new Vector3(x, top, -z), 0.19, 0.3, CAP, 6, 0.02);
  } else {
    builder.cylinder(base, 0.14, top + 1.2, TIMBER_PILE, 5);
  }
}

type Ground = (x: number, z: number) => number;
const ACCESS_RANGE = 290;

/** Keep vegetation off the walks between the pier ends and the gardens. */
export function jettyAccess(data: EnvironmentData) {
  const paths: { x: number; z: number; east: number; north: number }[] = [];
  for (const { points, floating, area } of data.manifest.piers) {
    if (floating || area || points.length < 4 || Math.hypot(points[0], points[1]) >= ACCESS_RANGE) continue;
    for (const [i, j] of [[0, 2], [points.length - 2, points.length - 4]]) {
      const x = points[i], z = points[i + 1], dx = x - points[j], dz = z - points[j + 1];
      const length = Math.hypot(dx, dz);
      if (length > .5 && data.ground(x + 7 * dx / length, z + 7 * dz / length) >= DECK_HEIGHT) {
        paths.push({ x, z, east: dx / length, north: dz / length });
      }
    }
  }
  return (x: number, z: number, spread: number) => paths.some(path => {
    const dx = x - path.x, dz = z - path.z;
    const along = dx * path.east + dz * path.north;
    return along > -1 && along < 12.3 && Math.abs(dx * path.north - dz * path.east) < .96 + spread;
  });
}

/** Join a mapped jetty to the bank as drawn. The heights and the pier
 * survey don't agree exactly about where the land starts. */
function landing(b: MeshBuilder, ends: Vector2[], ground: Ground, index: number) {
  const shore = (end: Vector2, next: Vector2) => {
    const along = end.clone().sub(next).normalize();
    const level = (run: number) => ground(end.x + run * along.x, end.y + run * along.y);
    return { end, along, level };
  };
  const a = shore(ends[0], ends[1]), c = shore(ends[ends.length - 1], ends[ends.length - 2]);
  const { end, along, level } = a.level(4) > c.level(4) ? a : c;
  if (level(7) < DECK_HEIGHT || !along.lengthSq()) return;
  const yaw = Math.atan2(along.y, along.x);
  const at = (run: number, y: number, out = 0) =>
    new Vector3(end.x + run * along.x - out * along.y, y, -end.y - run * along.y - out * along.x);
  let run = 0;
  while (run < 7 && level(run) < DECK_HEIGHT - .09) run += .25;
  if (run > .15) {
    b.box(at(run / 2, DECK_HEIGHT - .1), new Vector3(run, .2, 1.46), yaw, DECK_EDGE, DECK);
    const supports = Math.ceil(run / 3);
    for (let i = 1; i <= supports; i++) {
      for (const side of [-.61, .61]) b.cylinder(at(i * run / supports, -.3, side), .095, DECK_HEIGHT + .31, TIMBER_PILE);
    }
  }
  // Sandstone treads bedded into the slope, with low side walls.
  const width = hash(index, 61) > .5 ? 1.38 : 1.67;
  const stride = .30;
  let last = Math.max(DECK_HEIGHT, level(run));
  for (let i = 0; i < 17; i++) {
    const x = run + i * stride;
    const h = Math.max(last, level(x + stride) + .105);
    if (h - last > .33 || level(x) < 0) break;
    const bottom = Math.min(last - .19, level(x) - .24);
    const tone = hash(i, index + 70) > .46 ? 0xb5a487 : 0xc5b498;
    b.box(at(x + stride / 2, (h + bottom) / 2), new Vector3(stride, h - bottom, width), yaw, 0x836d50, tone);
    if (i % 3 === 0) for (const side of [-1, 1]) {
      b.box(at(x + .45, h, side * (width / 2 + .12)), new Vector3(.90, .73, .24), yaw, 0x877359, 0xc3b08d);
    }
    last = h;
  }
}

export function addJetties(builder: MeshBuilder | ((x: number, z: number) => MeshBuilder), data: EnvironmentData, quality: Quality, study = false, ground: Ground = data.ground) {
  const reach = quality === "high" ? (study ? 900 : 1400) : 800;
  const pick = typeof builder === "function" ? builder : () => builder;
  const { piers, piles } = data.manifest;
  piers.forEach((pier, index) => {
    const points: Vector2[] = [];
    for (let k = 0; k < pier.points.length; k += 2) points.push(new Vector2(pier.points[k], pier.points[k + 1]));
    if (points.length < 2 || Math.hypot(points[0].x, points[0].y) > reach) return;
    const b = pick(points[0].x, points[0].y);
    const top = pier.floating ? PONTOON_HEIGHT : DECK_HEIGHT;
    if (pier.area && points.length >= 3) {
      const ring = ShapeUtils.isClockWise(points) ? [...points].reverse() : points;
      if (pier.floating) deckPolygon(b, ring, top, 0.55, PONTOON_TOP, PONTOON);
      else deckPolygon(b, ring, top, 0.22, DECK, DECK_EDGE);
      // A pile at each corner, or the corners of a long deck thinned out.
      const every = Math.max(1, Math.round(ring.length / 6));
      ring.forEach((p, k) => {
        if (k % every === 0 && data.ground(p.x, p.y) < 0.3) pile(b, p.x, p.y, pier.floating ? 2.4 : top + 0.1, pier.floating);
        if (pier.floating || !study || p.length() > ACCESS_RANGE) return;
        // A polygon can have only its corners surveyed, even on a jetty
        // running 40 m out over the baths. Support both sides down its run.
        const next = ring[(k + 1) % ring.length], length = p.distanceTo(next);
        const count = Math.ceil(length / 4.6);
        for (let i = 1; i < count; i++) {
          const foot = p.clone().lerp(next, i / count);
          if (ground(foot.x, foot.y) < top) pile(b, foot.x, foot.y, top + .12, false);
        }
        if (length < 5) return;
        const yaw = Math.atan2(next.y - p.y, next.x - p.x);
        const mid = p.clone().lerp(next, .5);
        b.box(new Vector3(mid.x, top - .27, -mid.y), new Vector3(length, .19, .21), yaw, TIMBER_PILE);
        if (next.y < p.y) return;
        for (const h of [.43, .90]) b.box(new Vector3(mid.x, top + h, -mid.y), new Vector3(length, .043, .05), yaw, 0xb9c5bf);
        for (let j = 0; j <= count * 2; j++) {
          const post = p.clone().lerp(next, j / (count * 2));
          b.cylinder(new Vector3(post.x, top, -post.y), .036, .916, 0x929f99, 6);
        }
      });
      return;
    }
    // A centreline: lay a deck of typical width along it.
    const width = pier.floating ? 2.4 : 1.5;
    if (study && quality === "high" && !pier.floating && points[0].length() < ACCESS_RANGE) landing(b, points, ground, index);
    // Selected straight timber piers on the survey. Their first point
    // is the river end. Keep the approach and floating pontoons open.
    if (study && !pier.floating && points.length === 2 && [128,176,181,183,185,187,259,264].includes(index)) {
      const outward = points[0].clone().sub(points[1]).normalize();
      const seat = points[0].clone().addScaledVector(outward,-.56);
      const cast = seat.clone().addScaledVector(outward,4.13);
      if (data.ground(cast.x,cast.y) < -.3)
        b.graft(angler(index,top),new Matrix4().makeRotationY(Math.atan2(outward.x,-outward.y))
          .setPosition(seat.x,top+.014,-seat.y));
    }
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1];
      const pt = points[k];
      const length = a.distanceTo(pt);
      if (length < 0.5) continue;
      const yaw = Math.atan2(pt.y - a.y, pt.x - a.x);
      const mid = new Vector3((a.x + pt.x) / 2, 0, -(a.y + pt.y) / 2);
      if (pier.floating) {
        b.box(mid.setY(top - 0.27), new Vector3(length, 0.55, width), yaw, PONTOON, PONTOON_TOP);
      } else {
        b.box(mid.setY(top - 0.1), new Vector3(length + 0.3, 0.2, width), yaw, DECK_EDGE, DECK);
      }
      const across = new Vector2(-(pt.y - a.y), pt.x - a.x).normalize().multiplyScalar(width / 2 + (pier.floating ? 0.2 : -0.1));
      const close = study && mid.length() < 360 && !pier.floating;
      if (close) {
        const rail = mid.clone().add(new Vector3(across.x, 0, -across.y));
        for (const h of [.48,.93]) b.box(rail.setY(top + h), new Vector3(length,.05,.05), yaw, CAP);
        const planks = Math.ceil(length / (quality === "high" ? .159 : .32));
        const board = length / planks;
        const edge = across.clone().normalize().multiplyScalar(width / 2);
        const up = new Vector3(0, 1, 0);
        for (let i = 0; i < planks; i++) {
          const corner = (side: number, j: number) => {
            const t = ((i + j) * board + (j ? -.005 : .005)) / length;
            return new Vector3(a.x + t * (pt.x - a.x) + side * edge.x, top + .014, -a.y - t * (pt.y - a.y) - side * edge.y);
          };
          const colour = PLANKS[Math.floor(hash(i, index) * PLANKS.length)];
          b.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1), colour, up);
        }
      }
      const count = Math.max(1, Math.round(length / (pier.floating ? 9 : 4.5)));
      for (let step = 0; step <= count; step++) {
        const t = step / count;
        const x = a.x + (pt.x - a.x) * t;
        const z = a.y + (pt.y - a.y) * t;
        if (close) {
          b.cylinder(new Vector3(x + across.x,top,-z - across.y),.05,.95,CAP);
          if (data.ground(x,z) < .3) {
            b.cylinder(new Vector3(x - across.x,top,-z + across.y),.13,.58,BLACK_PILE,8);
            b.cylinder(new Vector3(x - across.x,top + .58,-z + across.y),.15,.17,CAP,8,.03);
          }
        }
        // Only where the jetty is over water; the landward end sits on the bank.
        if (data.ground(x, z) > 0.3) continue;
        const side = pier.floating ? (hash(index, step) < 0.5 ? 1 : -1) : 1;
        pile(b, x + across.x * side, z + across.y * side, pier.floating ? 2.4 : top + 0.05, pier.floating);
        if (!pier.floating) pile(b, x - across.x, z - across.y, top + 0.05, false);
      }
    }
  });
  // Charted piles standing on their own (the Woolwich Baths enclosure, pile berths).
  const baths: Vector2[] = [];
  for (let k = 0; k < piles.length; k += 2) {
    if (Math.hypot(piles[k], piles[k + 1]) > reach) continue;
    const b = pick(piles[k], piles[k + 1]);
    b.piles.push({ x: piles[k], z: -piles[k + 1], radius: 0.17 });
    b.cylinder(new Vector3(piles[k], -1.2, -piles[k + 1]), 0.17, 3.3, TIMBER_PILE, 6);
    b.cylinder(new Vector3(piles[k], 2.1, -piles[k + 1]), 0.19, 0.22, CAP, 6, 0.03);
    if (study && Math.hypot(piles[k] + 48, piles[k + 1] + 205) < 26) {
      baths.push(new Vector2(piles[k], piles[k + 1]));
    }
  }
  // The head rope of the enclosure hangs between adjoining piles.
  baths.sort((a, b) => a.x - b.x);
  for (let k = 1; k < baths.length; k++) {
    const a = baths[k - 1], end = baths[k], length = a.distanceTo(end);
    if (length > 6) continue;
    const b = pick(a.x, a.y), yaw = Math.atan2(end.y - a.y, end.x - a.x);
    const edge = (i: number, dy: number) => {
      const t = i / 8, p = a.clone().lerp(end, t);
      return new Vector3(p.x, .79 - .24 * Math.sin(t * Math.PI) + dy, -p.y);
    };
    for (let i = 0; i < 8; i++) {
      b.quad(edge(i, 0), edge(i + 1, 0), edge(i + 1, .041), edge(i, .041), 0x3c443b);
      if (i % 2) b.box(edge(i, .018), new Vector3(.14, .095, .09), yaw, 0xc8b378);
    }
  }
}

/** Metres from the middle of the course within which a jetty is near enough for its reflection to be missed. */
const MIRRORED = 260;

/** The near jetties as the river mirrors them: a deck, posts and a white rail, in a box apiece. */
export function addMirroredJetties(builder: MeshBuilder, data: EnvironmentData) {
  for (const pier of data.manifest.piers) {
    if (Math.hypot(pier.points[0], pier.points[1]) > MIRRORED) continue;
    const top = pier.floating ? PONTOON_HEIGHT : DECK_HEIGHT, width = pier.floating ? 2.4 : 1.5;
    if (pier.area) {
      const ring: Vector2[] = [];
      for (let k = 0; k < pier.points.length; k += 2) ring.push(new Vector2(pier.points[k], pier.points[k + 1]));
      deckPolygon(builder, ring, top, .34, DECK, DECK_EDGE);
      continue;
    }
    for (let k = 2; k < pier.points.length; k += 2) {
      const [ax, an, bx, bn] = pier.points.slice(k - 2, k + 2), length = Math.hypot(bx - ax, bn - an);
      if (length < 0.5) continue;
      const yaw = Math.atan2(bn - an, bx - ax), wx = -(bn - an) / length * width / 2, wn = (bx - ax) / length * width / 2;
      builder.box(new Vector3((ax + bx) / 2, top - 0.1, -(an + bn) / 2), new Vector3(length, 0.2, width), yaw, DECK_EDGE);
      if (pier.floating) continue;
      builder.box(new Vector3((ax + bx) / 2 + wx, top + 0.93, -(an + bn) / 2 - wn), new Vector3(length, 0.07, 0.07), yaw, CAP);
      const posts = Math.max(1, Math.round(length / 4.5));
      for (let i = 0; i <= posts; i++) {
        const x = ax + (bx - ax) * i / posts, n = an + (bn - an) * i / posts;
        if (data.ground(x, n) > 0.3) continue;
        for (const side of [-1, 1]) builder.box(new Vector3(x + side * wx, top / 2, -n - side * wn), new Vector3(0.26, top + 0.6, 0.26), yaw, BLACK_PILE);
      }
    }
  }
}
