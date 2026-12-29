// Small repeatable models in local metres. +Z faces the water. The tint
// channel changes just the painted parts from one instance to the next.
import { Vector3 } from "three";
import { MeshBuilder } from "../environment/build";

const chalk = 0xf6f1dd, timber = 0x645043, shade = 0x303c40, glass = 0x355469;
const p = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A piled timber boatshed, with a gabled tin roof, skids and a pair of
 * sliding doors. The dark recess behind them shows a dinghy on its cradle. */
export function boatshed(fine: boolean) {
  const b = new MeshBuilder();
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, colour: number) =>
    b.box(p(x, y, z), p(w, h, d), 0, colour);
  box(0, -.8, 0, 6.2, 1.6, 7.4, 0x706356);
  box(0, .11, .55, 6.55, .25, 8.9, 0xa19680);
  b.tint = 1;
  box(0, 1.93, 0, 6, 3.46, 7.15, 0xf9f6f0);
  b.tint = 0;
  box(0, 1.69, 3.61, 4.96, 2.91, .1, 0x1f292d);
  for (const s of [-1, 1]) {
    b.tri(p(-3, 3.65, s * 3.57), p(3, 3.65, s * 3.57), p(0, 5.03, s * 3.57), chalk);
    const eave = p(s * 3.44, 3.54, 4.05), ridge = p(0, 5.09, 4.05);
    b.quad(eave, ridge, p(0, 5.09, -4), p(eave.x, 3.54, -4), 0x73858a);
    b.bar(eave, ridge, .17, chalk);
    box(3.36 * s, 3.44, 0, .17, .19, 8.1, chalk);
    box(2.87 * s, 1.93, 3.65, .2, 3.57, .21, chalk);
    box(1.86 * s, 1.69, 3.71, 1.45, 2.9, .1, 0xe9e6d6);
    box(s * .82, .33, 4.3, .19, .2, 1.55, timber);
    if (!fine) continue;
    b.bar(p(1.22 * s, .34, 3.79), p(2.45 * s, 3.07, 3.79), .105, 0xaeaa96);
    box(s * 3.02, 2.34, 0, .08, 1.1, 4.32, glass);
    for (let i = -2; i <= 2; i++) box(s * 3.08, 2.34, i * 1.08, .08, 1.21, .1, chalk);
    b.quad(p(0, .83, 4.38), p(s * .9, 1.03, 3.67), p(s * .7, .48, 3.67), p(0, .48, 4.02), chalk);
    b.bar(p(0, .87, 4.38), p(s * .9, 1.05, 3.67), .09, 0x994532);
  }
  box(0, 3.25, 3.78, 5.85, .15, .2, shade);
  box(0, 4.07, 3.58, .94, .46, .09, glass);
  return b.build();
}

/** Alternating canvas gores, a scalloped edge and a low striped beach chair. */
export function parasol(fine: boolean) {
  const b = new MeshBuilder();
  const edge = (i: number, r: number, y: number) => p(r * Math.cos(i * Math.PI / 5), y, r * Math.sin(i * Math.PI / 5));
  b.cylinder(p(0, -1, 0), .045, 3.08, timber, 4);
  for (let i = 0; i < 10; i++) {
    b.tint = i % 2;
    const a = edge(i, 1.6, 1.62), d = edge(i + 1, 1.6, 1.62);
    b.tri(a, d, p(0, 2.21, 0), chalk);
    b.tri(a, d, edge(i + .5, 1.53, 1.38), chalk);
  }
  b.tint = 0;
  if (fine) {
    for (const x of [-.59, .59]) {
      for (const s of [-.3, .3]) {
        b.bar(p(x + s, -.35, .85), p(x + s, 1, .05), .05, timber);
        b.bar(p(x + s, -.35, .08), p(x + s, .49, .86), .05, timber);
      }
      b.tint = 1;
      b.quad(p(x - .3, .27, .59), p(x + .3, .27, .59), p(x + .3, .97, .08), p(x - .3, .97, .08), chalk);
      b.tint = 0;
      b.quad(p(x - .3, .27, .59), p(x + .3, .27, .59), p(x + .3, .45, .86), p(x - .3, .45, .86), chalk);
    }
  }
  return b.build();
}

/** A clinker tender hauled up on the sand. Narrow stem, flared gunwales
 * and three pale thwarts. The keel sits below the surface of the beach. */
export function tender() {
  const b = new MeshBuilder();
  const widths = [.41, .62, .66, .48, .04];
  const point = (i: number, s: number, top: boolean) =>
    p(i - 2, top ? .43 + .03 * (i - 1) ** 2 : -.28, widths[i] * s * (top ? 1 : .52));
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const a = point(i, s, true), d = point(i + 1, s, true);
      b.tint = 1;
      b.quad(a, d, point(i + 1, s, false), point(i, s, false), 0xffffff);
      b.tint = 0;
      b.bar(a, d, .065, chalk);
    }
    b.quad(point(i, -1, true), point(i, 1, true), point(i + 1, 1, true), point(i + 1, -1, true), timber);
    if (i) b.box(p(i - 2, .54, 0), p(.23, .06, widths[i] * 1.9), 0, 0xe2cb9e);
  }
  b.quad(point(0, -1, true), point(0, 1, true), point(0, 1, false), point(0, -1, false), 0x7f4831);
  return b.build();
}

/** A couple waiting for the ferry. A day pack, hat brim and a bent arm
 * break up the silhouettes even when they are only a few pixels high. */
export function passengers() {
  const b = new MeshBuilder();
  for (const side of [-1, 1]) {
    const x = side * .49, z = side * .16, skin = side > 0 ? 0xa56848 : 0xd19570;
    const v = (u: number, y: number, w: number) => p(x + u, y * (side === 1 ? .92 : 1), z + w);
    for (const s of [-1, 1]) {
      b.bar(v(.12 * s, .03, .06 * s), v(.09 * s, .94, 0), .14, 0x263c53);
      b.bar(v(.21 * s, 1.35, 0), v(.27 * s, 1.06, -.05), .096, skin);
      b.bar(v(.27 * s, 1.06, -.05), v(.22 * s, s === 1 ? 1.25 : .82, .19), .09, skin);
    }
    b.tint = side > 0 ? 1 : 0;
    b.cylinder(v(0, .82, 0), .18, .61, chalk, 6, .235);
    b.tint = 0;
    b.cylinder(v(0, 1.41, 0), .14, .29, skin, 7, .16);
    b.cylinder(v(0, 1.65, 0), .17, .13, side < 0 ? 0x49362a : chalk, 7, .105);
    if (side > 0) b.cylinder(v(0, 1.63, .025), .245, .035, chalk, 8);
    else b.box(v(0, 1.17, -.205), p(.34, .38, .19), 0, 0x953927);
  }
  return b.build();
}
