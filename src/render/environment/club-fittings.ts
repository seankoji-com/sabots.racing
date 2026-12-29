// What the clubhouse and its dock are finished with: windows, boards, concrete, sails, signs and deck gear. Light and
// shade that would cost something per pixel (the sky in the glass, shadow under the eaves, a wet foot on the ramp) is
// painted into the vertex colours instead, and everything goes into the clubhouse's one mesh.
import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, TorusGeometry, TubeGeometry, CatmullRomCurve3, Vector2, Vector3 } from "three";
import { clubCloth, type ClubRig } from "../craft/club-fleet";
import { smoothstep } from "../sabot/dims";
import type { MeshBuilder } from "./build";
import { hash } from "./data";

const colour = new Color();

/** A colour, lightened or darkened. */
export const tone = (hex: number, by = 1) => new Color(hex).multiplyScalar(by);

/** Faces with a colour at every corner, gathered up and grafted into the scenery in one go. */
export class Paint {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colours: number[] = [];

  /** A triangle whose corners each have a colour, and a normal where the surface is curved. */
  tri(p: readonly Vector3[], c: readonly Color[], n?: readonly Vector3[]) {
    const flat = new Vector3().subVectors(p[1], p[0]).cross(new Vector3().subVectors(p[2], p[0])).normalize();
    // Lit from both sides, so a normal has to agree with the winding.
    const order = n && n[0].dot(flat) < 0 ? [0, 2, 1] : [0, 1, 2];
    if (order[1] === 2) flat.negate();
    for (const i of order) {
      const normal = n?.[i] ?? flat;
      this.positions.push(p[i].x, p[i].y, p[i].z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colours.push(c[i].r, c[i].g, c[i].b);
    }
  }

  quad(p: readonly Vector3[], c: readonly Color[] | Color | number, n?: readonly Vector3[]) {
    const all = Array.isArray(c) ? c : Array<Color>(4).fill(typeof c === "number" ? colour.setHex(c).clone() : c as Color);
    this.tri([p[0], p[1], p[2]], [all[0], all[1], all[2]], n && [n[0], n[1], n[2]]);
    this.tri([p[0], p[2], p[3]], [all[0], all[2], all[3]], n && [n[0], n[2], n[3]]);
  }

  /** A shape made elsewhere, painted one colour. */
  shape(source: BufferGeometry, hex: number, place?: Matrix4) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (place) geometry.applyMatrix4(place);
    const { position, normal } = geometry.attributes;
    colour.setHex(hex);
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.colours.push(colour.r, colour.g, colour.b);
    }
    geometry.dispose();
    source.dispose();
  }

  /** A rope or hose along some points. */
  line(hex: number, radius: number, path: readonly Vector3[], segments = path.length * 4) {
    this.shape(new TubeGeometry(new CatmullRomCurve3([...path]), segments, radius, 4), hex);
  }

  /** A coil of rope lying flat. */
  coil(hex: number, at: Vector3, radius: number, turns = 3) {
    for (let i = 0; i < turns; i++) {
      const r = radius * (1 - i * 0.22);
      this.shape(new TorusGeometry(r, 0.026, 4, 14).rotateX(Math.PI / 2).translate(at.x + i * 0.012, at.y + 0.028 + i * 0.008, at.z - i * 0.01), hex);
    }
  }

  graftInto(builder: MeshBuilder) {
    if (!this.positions.length) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(this.colours, 3));
    builder.graft(geometry, new Matrix4());
  }
}

/** A wall, as the point `along` it at height `y`, `out` from its face. */
export type Face = (along: number, y: number, out: number) => Vector3;

export function panel(paint: Paint, face: Face, from: number, to: number, low: number, high: number, out: number, below: Color, above = below) {
  paint.quad([face(from, low, out), face(to, low, out), face(to, high, out), face(from, high, out)], [below, below, above, above]);
}

/** A bar standing proud of a wall: front, top, underside and ends. */
export function ledge(paint: Paint, face: Face, from: number, to: number, low: number, high: number, out: number, hex: number) {
  const face4 = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, by: number) => paint.quad([a, b, c, d], tone(hex, by));
  panel(paint, face, from, to, low, high, out, tone(hex, 0.94), tone(hex));
  face4(face(from, high, 0), face(to, high, 0), face(to, high, out), face(from, high, out), 1.12);
  face4(face(from, low, 0), face(to, low, 0), face(to, low, out), face(from, low, out), 0.5);
  for (const s of [from, to]) face4(face(s, low, 0), face(s, low, out), face(s, high, out), face(s, high, 0), 0.78);
}

/** How much light reaches a wall just under an eave or a slab at `top`. */
export const eaveShade = (y: number, top: number, depth = 0.9) => 1 - 0.55 * smoothstep(top - depth, top, y);

/**
 * Windows set back in a frame: lights of equal width from `from` to `to`. Each pane carries the sky in its upper part, a
 * dim room below with a lamp or a chair back here and there, a slant of glare, and the shadow of the head above it.
 */
export function glazing(
  paint: Paint, face: Face, from: number, to: number, low: number, high: number, lights: number,
  options: { frame?: number; sill?: number; seed?: number; fine?: boolean } = {},
) {
  const { frame = 0x6a4a3a, sill = 0xd9d6cc, seed = 1, fine = true } = options;
  // The lower lip of each weatherboard projects 45 mm. Leave enough depth
  // between it, the pane and its painted details, even across the river.
  const width = (to - from) / lights, h = high - low, glass = .058;
  for (let k = 0; k < lights; k++) {
    const a = from + k * width, b = a + width, chance = hash(seed, k);
    const sheen = 0.92 + 0.16 * hash(k, seed);
    // Room, horizon and sky, from the sill up.
    const rows: [number, number][] = [[0, 0x222a2e], [0.34, 0x2e3b42], [0.46, 0x55706c], [0.58, 0x7fa6c4], [0.86, 0xa9cbe6], [1, 0x3d5566]];
    for (let i = 1; i < rows.length; i++) {
      panel(paint, face, a, b, low + h * rows[i - 1][0], low + h * rows[i][0], glass, tone(rows[i - 1][1], sheen), tone(rows[i][1], sheen));
    }
    if (fine) {
      // A broken line of trees on the opposite bank. Keep the ridge continuous
      // across the mullions but let each pane catch a slightly different light.
      const bottom = low + h * .4;
      const ridge = (i: number) => low + h * (.465 + .036 * Math.sin(.48 * i + seed) + .038 * hash(seed, i));
      for (let j = 0; j < 9; j++) {
        const left = a + j * width / 9, right = left + width / 9, index = k * 9 + j;
        const colour = tone(0x456265, sheen * (.86 + .25 * hash(index, seed)));
        paint.quad([face(left, bottom, glass + .007), face(right, bottom, glass + .007),
          face(right, ridge(index + 1), glass + .007), face(left, ridge(index), glass + .007)], colour);
      }
      if (chance > 0.71) {
        const x = a + width * (.12 + .49 * hash(k, seed + 2));
        const y = low + h * (.25 + .09 * hash(k, seed + 4));
        panel(paint, face, x, x + .23 * width, y, y + h * .037, glass + .01, tone(0x926f46), tone(0xf1c47c));
      }
      if (chance < 0.7) {
        const x = a + width * (0.15 + 0.4 * hash(seed + 3, k));
        panel(paint, face, x, x + width * 0.24, low, low + h * (0.18 + 0.12 * chance), glass + .007, tone(0x141a1d));
      }
      if (hash(seed + 5, k) < .55) continue;
      // A stripe of glare dissolves into the blue towards its outer edge.
      const lean = width * 0.3, at = a + width * (0.08 + 0.3 * hash(seed + 5, k));
      paint.quad(
        [face(at, bottom, glass + .015), face(at + width * .21, bottom, glass + .015),
          face(at + lean + width * .21, high - .05, glass + .015), face(at + lean, high - .05, glass + .015)],
        [tone(0x59757d), tone(0x364e51), tone(0x7391a3), tone(0xbcd3e6)],
      );
    }
  }
  const bar = 0.05;
  ledge(paint, face, from - bar, to + bar, high, high + bar * 1.6, 0.13, frame);
  ledge(paint, face, from - bar * 2, to + bar * 2, low - bar * 1.4, low, 0.18, sill);
  for (let k = 0; k <= lights; k++) {
    const s = from + k * width;
    ledge(paint, face, s - bar / 2, s + bar / 2, low, high, k === 0 || k === lights ? 0.12 : 0.1, frame);
  }
  // A transom bar, and the shadow the head of the frame throws down the glass.
  if (fine) ledge(paint, face, from, to, low + h * 0.74, low + h * 0.77, .092, frame);
  panel(paint, face, from, to, high - h * 0.1, high, glass + .022, tone(0x35505f), tone(0x121a1f));
}

/** Courses of brick, each length a touch different, darker under whatever overhangs at `top`. */
export function brickwork(paint: Paint, face: Face, from: number, to: number, low: number, high: number, hex: number, top = high, seed = 0) {
  const rows = Math.round((high - low) / 0.215), rise = (high - low) / rows;
  for (let j = 0; j < rows; j++) {
    const y = low + j * rise, pieces = 7, step = (to - from) / pieces, shift = (j % 2) * step * 0.5;
    for (let i = 0; i <= pieces; i++) {
      const a = Math.max(from, from + i * step - shift), b = Math.min(to, from + (i + 1) * step - shift);
      if (b <= a) continue;
      const by = (0.91 + 0.18 * hash(i + seed, j)) * eaveShade(y + rise / 2, top);
      panel(paint, face, a, b, y + 0.022, y + rise, 0.006, tone(hex, by));
    }
    // The mortar between courses.
    panel(paint, face, from, to, y, y + 0.022, 0.006, tone(0x8a6255, eaveShade(y, top)));
  }
}

/** Lapped weatherboards: each leans out at its foot and shades the one below. */
export function weatherboards(paint: Paint, face: Face, from: number, to: number, low: number, high: number, hex: number, top = high) {
  const rows = Math.round((high - low) / 0.2), rise = (high - low) / rows;
  for (let j = 0; j < rows; j++) {
    const y = low + j * rise, by = (0.95 + 0.1 * hash(j, 17)) * eaveShade(y, top);
    paint.quad(
      [face(from, y, 0.045), face(to, y, 0.045), face(to, y + rise, 0.008), face(from, y + rise, 0.008)],
      [tone(hex, by * 1.05), tone(hex, by * 1.05), tone(hex, by * 0.8), tone(hex, by * 0.8)],
    );
    panel(paint, face, from, to, y - 0.012, y, 0.045, tone(hex, by * 0.6));
  }
}

/**
 * A slope of terracotta tiles in lapped courses. `slope` gives the point `along` the eave and `up` the slope, each 0 to 1,
 * standing `out` from it.
 */
export function tiles(paint: Paint, slope: (along: number, up: number, out: number) => Vector3, courses: number, columns: number, hex: number, seed = 0) {
  for (let j = 0; j < courses; j++) {
    const low = j / courses, high = (j + 1) / courses;
    for (let i = 0; i < columns; i++) {
      const a = i / columns, b = (i + 1) / columns, by = 0.84 + 0.34 * hash(i + seed * 31, j + 7);
      // Weathered darker toward the ridge and the eave, where the moss takes hold.
      const age = 0.86 + 0.14 * Math.sin(Math.PI * low);
      paint.quad([slope(a, low, 0.075), slope(b, low, 0.075), slope(b, high, 0.02), slope(a, high, 0.02)],
        [tone(hex, 1.12 * by * age), tone(hex, 1.12 * by * age), tone(hex, 0.72 * by * age), tone(hex, 0.72 * by * age)]);
    }
    paint.quad([slope(0, low, 0), slope(1, low, 0), slope(1, low, 0.075), slope(0, low, 0.075)], tone(hex, 0.38));
  }
  // The ridge capping.
  paint.quad([slope(0, 0.965, 0.1), slope(1, 0.965, 0.1), slope(1, 1, 0.14), slope(0, 1, 0.14)], tone(hex, 0.92));
}

// Painted capitals for the boards on the waterfront. Each path is the centre of a brush
// stroke, in pairs across and up from the baseline. Round letters overshoot it slightly.
const ROUND = [4.1, 4.7, 3.8, 5.27, 3.28, 5.69, 2.66, 5.9, 2, 5.95, 1.26, 5.82, .65, 5.44,
  .22, 4.87, 0, 4, 0, 1.8, .22, .95, .65, .35, 1.26, -.02, 2, -.14, 2.66, -.09, 3.28, .13, 3.8, .53];
const CAPS: Record<string, number[][]> = {
  A: [[-.14, -.4, 1.98, 5.8, 2.36, 5.8, 4.48, -.4], [.62, 1.52, 3.72, 1.52]],
  B: [[0, 2.96, 0, 5.8, 2.55, 5.8, 3.25, 5.63, 3.71, 5.15, 3.85, 4.45, 3.71, 3.73, 3.25, 3.18, 2.55, 2.96, 0, 2.96],
    [0, 3.1, 0, 0, 2.64, 0, 3.39, .18, 3.93, .70, 4.1, 1.52, 3.93, 2.23, 3.45, 2.76, 2.55, 2.96]],
  C: [[...ROUND, 4.1, 1.1]],
  D: [[0, 3, 0, 5.8, 1.89, 5.8, 2.91, 5.66, 3.6, 5.18, 4, 4.5, 4.11, 3.55,
    4.11, 2.25, 4, 1.3, 3.6, .62, 2.91, .14, 1.89, 0, 0, 0, 0, 3]],
  E: [[3.87, 0, 0, 0, 0, 5.8, 3.87, 5.8], [0, 2.98, 3.4, 2.98]],
  F: [[0, -.57, 0, 5.8, 3.87, 5.8], [0, 2.98, 3.4, 2.98]],
  G: [[...ROUND, 4.02, .77, 4.02, 2.66, 2, 2.66]],
  H: [[0, -.57, 0, 6.37], [0, 2.96, 4, 2.96], [4, -.57, 4, 6.37]],
  I: [[0, -.57, 0, 6.37]],
  L: [[0, 6.37, 0, 0, 3.93, 0]],
  M: [[0, -.57, 0, 5.8, .3, 5.8, 2.35, 1.6, 2.65, 1.6, 4.7, 5.8, 5, 5.8, 5, -.57]],
  N: [[0, -.57, 0, 6.37], [0, 6, 4.22, -.21], [4.22, -.57, 4.22, 6.37]],
  O: [[...ROUND, 4.08, 1.23, 4.2, 2.1, 4.2, 3.71, 4.1, 4.7]],
  P: [[0, -.57, 0, 5.8, 2.55, 5.8, 3.25, 5.63, 3.71, 5.15, 3.85, 4.45, 3.71, 3.6, 3.25, 3.02, 2.55, 2.8, 0, 2.8]],
  R: [[0, -.57, 0, 5.8, 2.55, 5.8, 3.25, 5.63, 3.71, 5.15, 3.85, 4.45, 3.71, 3.6, 3.25, 3.02, 2.55, 2.8, 0, 2.8], [1.9, 2.8, 4.2, -.5]],
  S: [[3.88, 4.9, 3.31, 5.54, 2.62, 5.84, 1.76, 5.91, .93, 5.75, .38, 5.37, .09, 4.8, .09, 4.16,
    .38, 3.64, .98, 3.24, 3.05, 2.64, 3.65, 2.28, 3.96, 1.75, 3.96, 1.06, 3.67, .46, 3.04, .02, 2.13, -.12,
    1.3, -.06, .58, .22, -.02, .8]],
  T: [[-.47, 5.8, 4.51, 5.8], [2.02, 5.8, 2.02, -.57]],
  U: [[0, 6.37, 0, 1.71, .14, 1, .55, .38, 1.2, 0, 2, -.12, 2.79, 0, 3.45, .38, 3.86, 1, 4, 1.71, 4, 6.37]],
  W: [[-.2, 6.2, 1.3, 0, 1.7, 0, 2.9, 4.8, 3.1, 4.8, 4.3, 0, 4.7, 0, 6.2, 6.2]],
  Y: [[-.3, 6.2, 2, 2.9], [4.3, 6.2, 2, 2.9], [2, 3.2, 2, -.57]],
  " ": [],
};

/** Mitre the edges where the brush turns, keeping the ink in the same mesh as the wall. */
function letter(paint: Paint, path: number[], point: (x: number, y: number) => Vector3, ink: number) {
  const normal = (i: number) => new Vector2(path[i + 1] - path[i + 3], path[i + 2] - path[i]).normalize();
  let previous: [Vector3, Vector3] | undefined;
  for (let i = 0; i < path.length; i += 2) {
    const n = normal(Math.max(0, i - 2));
    const m = normal(Math.min(path.length - 4, i));
    const offset = n.clone().add(m).multiplyScalar(.57 / (1 + n.dot(m)));
    const c = point(path[i] - offset.x, path[i + 1] - offset.y);
    const d = point(path[i] + offset.x, path[i + 1] + offset.y);
    if (previous) paint.quad([...previous, d, c], ink);
    previous = [c, d];
  }
}

/** An enamel sign with the same pair of sails as the skipper's cap. */
export function sign(paint: Paint, face: Face, words: string, middle: number, low: number, height: number, out: number) {
  const scale = height / 10.7, ink = 0xfffae8, gold = tone(0xfbb62f), white = tone(ink);
  const spacing: Record<string, number> = { I: 2.57, L: 5.72, E: 5.9, A: 6.94, S: 6.46, T: 6.45, " ": 3.02, F: 5.9, M: 7.6, P: 6.2, W: 8.7, Y: 6.3 };
  const advance = (c: string) => spacing[c] ?? 6.57;
  const width = [...words].reduce((sum, c) => sum + advance(c), 13.23);
  const half = width * scale / 2;
  const right = face(1, low, 0).sub(face(0, low, 0)), outward = face(0, low, 1).sub(face(0, low, 0));
  const way = right.dot(new Vector3(0, 1, 0).cross(outward)) >= 0 ? 1 : -1;
  ledge(paint, face, middle - half, middle + half, low, low + height, out, 0x1b395a);
  const at = (x: number, y: number) => face(middle + way * (x * scale - half), low + y * scale, out + .008);
  paint.tri([at(2.1, 4), at(5.5, 4), at(5.5, 7.98)], [gold, gold, gold]);
  paint.tri([at(6.04, 4), at(9.37, 4), at(6.04, 9.06)], [white, white, white]);
  paint.quad([at(1.44, 3.4), at(10.12, 3.4), at(8.96, 2.24), at(2.16, 2.24)], ink);
  for (const x of [.82, width - .82]) for (const y of [.93, 9.77]) {
    paint.quad([at(x - .21, y), at(x, y + .21), at(x + .21, y), at(x, y - .21)], 0xbcc1b9);
  }
  let pen = 12.68;
  for (const c of words) {
    for (const path of CAPS[c]) letter(paint, path, (x, y) => at(pen + x, 2.45 + y), ink);
    pen += advance(c);
  }
}

/** A point on a deck or ramp: `across` it and `along` it, each 0 to 1. */
export type Floor = (across: number, along: number) => Vector3;

/**
 * Weathered boards laid across a floor with a shadow gap between each: every board silvered or browned on its own,
 * some butted from two lengths, the ends showing. `count` boards run along the floor's length.
 */
export function boards(paint: Paint, floor: Floor, count: number, seed: number, boats: Matrix4[] = []) {
  const thick = .05;
  // The hull shades several planks. Close to each trolley wheel less sky reaches the boards.
  // Bake this once in each boat's own frame, keeping the planking visible through the shade.
  const local = boats.map(place => place.clone().invert()), point = new Vector3();
  const light = (p: Vector3) => {
    let amount = 1;
    for (const matrix of local) {
      const { x, z } = point.copy(p).applyMatrix4(matrix);
      const hull = (x / .71) ** 2 + (z / 1.26) ** 4;
      const wheel = ((Math.abs(x) - .69) / .21) ** 2 + ((z - .12) / .26) ** 2;
      amount *= (1 - .68 * Math.exp(-hull)) * (1 - .82 * Math.exp(-wheel));
    }
    return amount;
  };
  const palette = [0x9a978c, 0xa8a59a, 0x8d877a, 0x99917f, 0xb0ada3, 0x857a69];
  const down = new Vector3(0, -thick, 0), under = new Vector3(0, -thick * 0.7, 0);
  // The dark under the boards shows through the gaps.
  paint.quad([floor(0, 0), floor(1, 0), floor(1, 1), floor(0, 1)].map((p) => p.add(under)), 0x4a4439);
  for (let i = 0; i < count; i++) {
    const a = i / count, b = (i + 0.93) / count, joint = 0.3 + 0.4 * hash(seed, i);
    const lengths = hash(i, seed + 9) > 0.45 ? [[0, joint - 0.003], [joint + 0.003, 1]] : [[0, 1]];
    lengths.forEach(([from, to], k) => {
      const base = palette[Math.floor(hash(i * 3 + k, seed) * palette.length)];
      const by = 0.94 + 0.12 * hash(seed + k, i * 7);
      const n = boats.length ? Math.ceil(floor(from, a).distanceTo(floor(to, a)) / .21) : 1;
      for (let j = 0; j < n; j++) {
        const lo = from + (to - from) * j / n, hi = from + (to - from) * (j + 1) / n;
        const p = [floor(lo, a), floor(hi, a), floor(hi, b), floor(lo, b)];
        const grain = [1 - .07 * j / n, 1 - .07 * (j + 1) / n, 1.03 - .13 * (j + 1) / n, 1.03 - .13 * j / n];
        paint.quad(p, p.map((at, i) => tone(base, by * grain[i] * light(at))));
      }
    });
    for (const u of [0, 1]) {
      const p = floor(u, a), q = floor(u, b);
      paint.quad([p, q, q.clone().add(down), p.clone().add(down)], tone(0x6b6253, 0.8 + 0.3 * hash(i, seed)));
    }
  }
}

/**
 * A concrete ramp from `top` (along 0) into the water (along 1): grooved for grip, patched and stained, dark where the
 * river wets it, with a band of weed along the waterline and tufts of it trailing.
 */
export function concrete(paint: Paint, floor: Floor, cells: number, seed: number, fine = true) {
  const across = fine ? 6 : 2, along = fine ? cells : Math.ceil(cells / 2);
  const shade = (p: Vector3, i: number, j: number) => {
    const wet = 1 - smoothstep(0.02, 0.17, p.y), weed = 1 - smoothstep(0.03, 0.11, Math.abs(p.y - 0.01) + 0.05 * hash(i, j + seed));
    return tone(0xaaa69a, 0.86 + 0.22 * hash(i * 13 + seed, j)).lerp(tone(0x55574e), wet * 0.85).lerp(tone(0x46552a), weed * 0.8)
      .multiplyScalar(p.y < -0.05 ? 0.6 : 1);
  };
  const up = new Vector3(0, 1, 0);
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const p = [floor(i / across, j / along), floor((i + 1) / across, j / along), floor((i + 1) / across, (j + 1) / along), floor(i / across, (j + 1) / along)];
      paint.quad(p, [shade(p[0], i, j), shade(p[1], i + 1, j), shade(p[2], i + 1, j + 1), shade(p[3], i, j + 1)]);
    }
  }
  if (!fine) return;
  // Grooves across the slope, an expansion joint down the middle and the kerb faces.
  const groove = (from: Vector3, to: Vector3, width: Vector3) => {
    const lift = up.clone().multiplyScalar(0.004);
    const p = [from, to, to.clone().add(width), from.clone().add(width)].map((q) => q.clone().add(lift));
    paint.quad(p, p.map((q) => shade(q, 3, 5).multiplyScalar(0.78)));
  };
  const rows = along * 2;
  for (let j = 1; j < rows; j++) groove(floor(0.03, j / rows), floor(0.97, j / rows), floor(0, (j + 0.14) / rows).sub(floor(0, j / rows)));
  for (let j = 0; j < along; j++) groove(floor(0.5, j / along), floor(0.5, (j + 1) / along), floor(0.506, 0).sub(floor(0.5, 0)));
  for (const u of [0, 1]) for (let j = 0; j < along; j++) {
    const p = floor(u, j / along), q = floor(u, (j + 1) / along), down = new Vector3(0, -0.2, 0);
    paint.quad([p, q, q.clone().add(down), p.clone().add(down)], tone(0x6e6c63, 1 - 0.5 * smoothstep(0, 1, j / along)));
  }
  // Weed trailing from the waterline, on a ramp that reaches it.
  if (floor(0.5, 1).y > 0) return;
  let lowest = 1;
  while (lowest > 0 && floor(0.5, lowest).y < 0.03) lowest -= 0.02;
  for (let i = 0; i < 70; i++) {
    const u = hash(seed, i), p = floor(u, lowest + 0.09 * (hash(i, seed) - 0.3)), q = floor(Math.min(1, u + 0.012 + 0.02 * hash(i, 5)), lowest);
    const tip = floor(u, Math.min(1, lowest + 0.05 + 0.07 * hash(i, 8)));
    p.y += 0.01; q.y += 0.01; tip.y += 0.012;
    paint.tri([p, q, tip], [tone(0x4f5f24), tone(0x5d6b2c), tone(0x2e3a16)]);
  }
}

/** A round pile, dark and weedy where the river reaches it. */
export function roundPile(builder: MeshBuilder, at: Vector3, radius: number, top: number, hex: number) {
  builder.piles.push({ x: at.x, z: at.z, radius });
  builder.cylinder(at.clone().setY(-1.2), radius * 1.04, 1.42, 0x27301d, 7, radius * 1.04, null);
  builder.cylinder(at.clone().setY(0.22), radius, top - 0.22, hex, 7);
  builder.cylinder(at.clone().setY(0.2), radius * 1.07, 0.07, 0x55584a, 7, radius * 1.02, null);
}

/** A steel bollard with a mushroom head. */
export function bollard(builder: MeshBuilder, at: Vector3) {
  builder.cylinder(at, 0.075, 0.26, 0x23272a, 8, 0.065, null);
  builder.cylinder(at.clone().setY(at.y + 0.26), 0.11, 0.07, 0x34393d, 8, 0.075, 0x5d6468);
}

// Centre lines of the cloth numerals, in tenths of a digit width. A fixed stroke width on the
// sail keeps the tops as wide as the feet even where the cloth narrows towards the head.
const DIGITS: Record<string, [number, number][]> = {
  0: [[5, 0], [2, .7], [.3, 3], [0, 6], [0, 11], [.4, 14], [2, 16.3], [5, 17], [8, 16.3], [9.6, 14], [10, 11], [10, 6], [9.7, 3], [8, .7], [5, 0]],
  1: [[1, 4], [5.5, 0], [5.5, 18]],
  2: [[0, 4.7], [.6, 2.3], [2.4, .6], [5, 0], [8, .6], [9.6, 2.5], [10, 5], [9.2, 7], [7.8, 8.7], [.5, 15.3], [0, 17], [10.8, 17]],
  3: [[0, 3.9], [.9, 1.5], [3, .3], [5, 0], [8, .6], [9.2, 2.3], [9.4, 5], [8, 7.4], [4, 8.3], [8, 8.8], [10, 11.3], [9.7, 14], [8, 16.2], [5, 17], [2, 16.5], [.4, 15], [0, 13]],
  4: [[7.7, 18], [7.7, 0], [.2, 11.3], [.2, 12.1], [11.6, 12.1]],
  5: [[9.8, 0], [1.8, 0], [.7, 8], [3.4, 6.6], [6, 6.4], [8.6, 7.6], [10, 10], [10, 13], [9, 15], [7, 16.6], [4, 17], [1.1, 15.7], [0, 13]],
  6: [[9.5, 3.9], [8.5, 1.5], [6, 0], [3, .6], [1, 2.5], [0, 6], [0, 12.3], [1.3, 15.5], [4, 17], [7, 16.7], [9.4, 15], [10, 11], [9, 8.4], [6.6, 7], [3.7, 7], [1.2, 8.4], [0, 11]],
  7: [[-.8, 0], [10, 0], [5.3, 8], [3.4, 13], [2.4, 18]],
  8: [[5, 8], [1.9, 7.2], [.7, 5], [.8, 2.6], [2.4, .5], [5, 0], [7.6, .5], [9.2, 2.6], [9.3, 5], [8, 7.2], [5, 8], [1.6, 9.2], [0, 11.6], [.4, 14.5], [2.3, 16.5], [5, 17], [7.7, 16.5], [9.6, 14.5], [10, 11.6], [8.4, 9.2], [5, 8]],
  9: [[.5, 13], [1.7, 15.6], [4, 17], [7, 16.5], [9, 14.5], [10, 11], [10, 5], [8.7, 1.6], [6, 0], [3, .3], [.6, 2], [0, 6], [1, 8.6], [3.4, 10], [6.3, 10], [8.8, 8.6], [10, 6]],
};

/**
 * A Sabot's sail hanging with shape in it: full in the middle, twisting off at the head, with its roach, luff sleeve,
 * panel seams, battens, window and number. `band` paints the head panel.
 */
export function sail(
  paint: Paint, place: Matrix4, rig: ClubRig, cloth: number, band: number, number: string, seed: number, fine = true,
) {
  const ROWS = fine ? 20 : 12, COLUMNS = fine ? 12 : 6;
  const at = (u: number, up: number) => new Vector3(...clubCloth(rig, u, up, seed));
  const facing = (u: number, up: number) => {
    const du = at(Math.min(1, u + 0.02), up).sub(at(Math.max(0, u - 0.02), up));
    const dv = at(u, Math.min(1, up + 0.02)).sub(at(u, Math.max(0, up - 0.02)));
    return dv.cross(du).normalize();
  };
  const turn = new Matrix4().extractRotation(place);
  const set = (u: number, up: number, lift = 0) => at(u, up).addScaledVector(facing(u, up), lift).applyMatrix4(place);
  const normal = (u: number, up: number) => facing(u, up).applyMatrix4(turn);
  type UV = [number, number];
  const panel = (corners: UV[], hex: number, lift: number, shade = 1) => {
    // Cloth is brighter where it curves to the wind and dimmer toward the leech and boom.
    paint.quad(
      corners.map(([u, v]) => set(u, v, lift)),
      corners.map(([u, v]) => tone(hex, shade * (0.82 + 0.26 * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.12))) * (0.86 + 0.16 * smoothstep(0, 0.3, v)))),
      corners.map(([u, v]) => normal(u, v)),
    );
  };
  const patch = (u: number, end: number, v: number, top: number, hex: number, lift: number, shade = 1) =>
    panel([[u, v], [end, v], [end, top], [u, top]], hex, lift, shade);
  for (let j = 0; j < ROWS; j++) {
    const v0 = j / ROWS, v1 = (j + 1) / ROWS, panelTone = 0.95 + 0.08 * hash(Math.floor(j / 3), seed);
    for (let i = 0; i < COLUMNS; i++) {
      // The window is a panel in the cloth. A second, flatter surface can poke through its belly.
      const u = i / COLUMNS;
      const window = v0 >= .08 && v1 <= .2 && u >= .25 && u < .67;
      patch(u, (i + 1) / COLUMNS, v0, v1, window ? 0x90a9b3 : v0 >= .75 ? band : cloth, 0, panelTone);
    }
  }

  for (const side of [-1, 1]) {
    const lift = .006 * side;
    if (fine) {
      // Luff sleeve round the mast, leech tape, foot rope and panel seams.
      for (let j = 0; j < ROWS; j++) {
        const v = j / ROWS, top = (j + 1) / ROWS;
        patch(0, .039, v, top, 0xb9bec2, lift, .9);
        patch(.98, 1, v, top, 0x8f969c, lift);
      }
      for (let i = 0; i < COLUMNS; i++) {
        patch(i / COLUMNS, (i + 1) / COLUMNS, 0, .012, 0x8f969c, lift);
        for (const v of [.22, .41, .64, .75]) patch(i / COLUMNS, (i + 1) / COLUMNS, v, v + .004, 0xbcc1c3, lift);
      }
    }
    // A batten runs in one straight pocket from the leech. Only the top one reaches the mast.
    for (const v of [.27, .47, .78]) {
      const from = v > .7 ? .045 : .53, strips = fine ? 6 : 3;
      const edge = (i: number, top: number): UV => [from + (.99 - from) * i / strips, v - .021 * (1 - i / strips) + top];
      for (let i = 0; i < strips; i++) {
        panel([edge(i, 0), edge(i + 1, 0), edge(i + 1, .012), edge(i, .012)], v > .7 ? 0xd8d9ce : 0xb3b8b9, lift * 1.55);
      }
    }
    // The little clog above the top batten distinguishes the Sabots from the skiffs.
    if (rig.luff < 3.5) {
      const ink = band === cloth ? 0x193364 : 0xf7f4e6;
      const edge = [[.13, .851, .844], [.2, .854, .84], [.32, .853, .839], [.43, .862, .839],
        [.56, .865, .84], [.64, .858, .844]] as const;
      for (let i = 1; i < edge.length; i++) {
        const [u, top, low] = edge[i - 1], [x, high, base] = edge[i];
        panel([[u, low], [x, base], [x, high], [u, top]], ink, lift * 1.3);
      }
    }
    // Set the stroke in the cloth's coordinates before bending it round the belly.
    // Fit a complete line at its narrowest point, allowing for overhanging strokes such as the 7.
    const size = .86 * rig.chord(.61) / (number.length * 15.1);
    [...number].forEach((digit, n) => {
      const mark = (x: number, y: number): UV => {
        const v = .61 - size * y / rig.luff;
        return [.485 - side * size * (x - 5 + 15.1 * (n - (number.length - 1) * .5)) / rig.chord(v), v];
      };
      const path = DIGITS[digit];
      let previous: UV[] | undefined;
      for (let i = 0; i < path.length; i++) {
        const [x, y] = path[i];
        const [ax, ay] = path[Math.max(0, i - 1)], [bx, by] = path[Math.min(path.length - 1, i + 1)];
        const left = new Vector2(x - ax, y - ay).normalize(), right = new Vector2(bx - x, by - y).normalize();
        const tangent = left.clone().add(right).normalize();
        const scale = 1.09 / Math.max(.63, tangent.dot(i ? left : right));
        const dx = -scale * tangent.y, dy = scale * tangent.x;
        const next = [mark(x + dx, y + dy), mark(x - dx, y - dy)];
        if (previous) panel([previous[0], next[0], next[1], previous[1]], 0x192230, lift * (fine ? 1.8 : 2.7));
        previous = next;
      }
    });
  }
}
