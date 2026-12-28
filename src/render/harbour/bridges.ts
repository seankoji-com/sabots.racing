import { Group, Mesh, type Material } from "three";
import { footing, SPIT, type Crossing } from "../../harbour/crossings";
import { clamp, radians, type Point } from "../../sim/math";
import { site, GRANITE, INK, RED, RIVET, STEEL, WHITE } from "./site";

const CONCRETE = 0xbcbdb6, DECK = 0x777976;
type Frame = ReturnType<typeof site>;

function road({ box }: Frame, start: number, end: number, h: number, width: number, steel: boolean) {
  const length = end - start, mid = (start + end) * .5;
  const tone = steel ? 0x586b70 : CONCRETE;
  box(0, h, mid, width, 1.32, length, tone, DECK);
  for (const side of [-1, 1]) {
    const edge = side * (width * .5 - .2);
    box(edge, h + .88, mid, .39, .62, length, CONCRETE);
    box(edge, h + 1.54, mid, .16, .14, length, STEEL);
    box(side * width * .38, h - .91, mid, width * .07, .86, length, tone);
    box(side * width * .12, h - .91, mid, width * .07, .86, length, tone);
    const posts = Math.ceil(length / 7);
    for (let i = 0; i <= posts; i++) box(edge, h + 1.37, start + length * i / posts, .12, .45, .13, STEEL);
    if (length > 60) for (let i = start + 14; i < end; i += 36) {
      box(edge, h + 4.6, i, .19, 8, .19, RIVET);
      box(edge - side * .65, h + 8.65, i, 1.7, .24, .5, WHITE);
    }
  }
}

function supports(frame: Frame, span: Crossing) {
  const { at, bar, box, b } = frame;
  for (const u of span.piers) {
    const [, , w, d] = footing(span, u), width = w / 10, depth = d / 10;
    const h = span.height;
    box(0, -.52, u, width, 2.5, depth, 0x6b6156, GRANITE);
    const swing = span.form === "swing" && u === 0;
    const tower = span.form === "stay" && Math.abs(u) < 200;
    if (swing) {
      b.cylinder(at(0, 0, u), 6.9, h - 1.5, 0x7a6354, 24);
      b.cylinder(at(0, h - 1.7, u), 7.5, 1.28, INK, 24);
      continue;
    }
    for (const side of [-1, 1]) {
      const s = side * width * .35;
      box(s, h * .48, u, tower ? 5.1 : 2.45, h - .4, depth * .86, CONCRETE);
      if (span === SPIT && Math.abs(u) === 15) {
        box(0, 3.26, u, 19, 6, depth, GRANITE);
        box(0, 1.47, u, width, 1.56, depth, 0x41352b);
        for (const x of [2, 6, 10, 14]) box(side * x, 1.4, u, .51, 4.1, depth + .18, INK);
        if (u < 0 && side > 0) {
          box(s, h + 2.2, u, 4.61, 4.32, 4.85, WHITE);
          box(s, h + 3.15, u, 4.81, 1.56, 5.04, 0x344553);
          box(s, h + 4.5, u, 5.4, .58, 5.5, 0x66907b);
        }
      }
      if (span.form === "rail")
        bar(at(s, .7, u), at(-s, h - 1.48, u), .5, RIVET);
    }
    box(0, h - 1.5, u, width, 1.52, depth, CONCRETE);
  }
}

function truss({ at, box, bar }: Frame, span: Crossing) {
  const { piers, height: h, width } = span;
  const rail = span.form === "rail";
  const colour = rail ? 0x49595b : 0x647f82;
  const size = Math.min(8.8, (piers[1] - piers[0]) * .16);
  const centre = width > 25 ? width * .24 : 0;
  for (let i = 1; i < piers.length; i++) {
    const start = piers[i - 1], end = piers[i];
    const level = h + .75;
    const step = (end - start) / 8;
    const half = Math.min(7.4, width * .47);
    const joint = (side: number, k: number, top: boolean) =>
      at(centre + side * half, level + (top ? size : 0), start + step * k);
    for (const side of [-1, 1]) for (let k = 0; k < 8; k++) {
      const top = joint(side, k, true), bottom = joint(side, k, false);
      if (k > 0) {
        bar(top, bottom, .39, colour);
        if (size > 5.6) bar(top, joint(-side, k, true), .41, colour);
        if (k < 7) bar(top, joint(side, k + 1, true), .64, colour);
      }
      bar(k < 4 ? bottom : top, joint(side, k + 1, k < 4), .46, colour);
    }
    if (span.name === "Ryde Bridge" && start === 10) {
      for (const u of [start, end]) {
        for (const side of [-1, 1]) box(centre + side * half, h + 13, u, 1.6, 26, 2.72, RIVET);
        box(centre, h + 25, u, half * 2 + 2.2, 2.71, 3.08, RIVET);
        box(centre, h + 22.3, u, half * 1.64, 2.6, 2.61, INK);
      }
    }
  }
}

// Anzac Bridge. Two 120 m inverted Ys carry the 345 m main span.
function cableStays({ at, bar, box }: Frame) {
  for (const dir of [-1, 1]) {
    const u = dir * 172.5;
    for (const side of [-1, 1]) {
      bar(at(side * 17.6, .6, u), at(side * 17.6, 31, u), 5.28, GRANITE, 5.4);
      bar(at(side * 17.6, 31, u), at(0, 73, u), 4.8, CONCRETE, 4.4);
      for (const bank of [-1, 1]) for (let i = 0; i < 16; i++) {
        const z = u + dir * bank * (27 + (bank < 0 ? 9.2 : 7.5) * i);
        bar(at(side * .88, 73 + 2.82 * i, u), at(side * 15.42, 30.85, z), .29, 0xe2e5e6);
      }
    }
    box(0, 96, u, 5.2, 48, 6.4, CONCRETE);
    box(0, 120, u, 5.54, .78, 6.68, WHITE);
    box(0, 126, u, .23, 12, .23, RIVET);
    box(0, 130.4, u + 3.6, .14, 3.4, 7.1, 0x1c375b);
  }
}

export function spanModel(span: Crossing) {
  const frame = site(span.x, span.z, span.heading);
  const { width, length, height, form } = span;
  const open = form === "bascule";
  const steel = open || form === "through" || form === "rail" || form === "swing";
  if (open) {
    road(frame, -.5 * length, -15, height, width, true);
    road(frame, 15, .5 * length, height, width, true);
  } else road(frame, -.5 * length, .5 * length, height, width, steel);
  supports(frame, span);
  if (form === "through" || form === "rail") truss(frame, span);
  if (form === "stay") cableStays(frame);
  if (form === "swing") {
    frame.box(0, height + 4.2, 0, 6, 1.4, 6, WHITE);
    frame.box(0, height + 5.8, 0, 5.8, 2.04, 5.8, 0x478484);
    frame.box(0, height + 7.1, 0, 7.1, .63, 7.1, RED);
    for (const side of [-1, 1]) frame.box(side * 2.5, height + 2, 0, .42, 3.84, 5.7, INK);
  }
  return frame.b;
}

/** The Spit opens automatically on approach. Keep the whole channel clear
 * before the sailor reaches the fenders, regardless of frame rate. */
export function openingLeaf(material: Material) {
  const group = new Group();
  group.name = "Spit lifting span";
  group.position.set(SPIT.x - 15 * SPIT.s, SPIT.height, -SPIT.z + 15 * SPIT.c);
  group.rotation.y = -radians(SPIT.heading);
  const frame = site(0, 0, 0);
  road(frame, 0, 30, 0, SPIT.width, true);
  for (const x of [-7, -3, 3, 7]) frame.box(x, -1.11, 15, .79, 1.5, 30, STEEL);
  frame.box(0, -.58, -1.45, 13.42, 3, 3, GRANITE);
  const leaf = new Mesh(frame.b.build(), material);
  leaf.castShadow = true;
  group.add(leaf);
  return {
    group,
    update(at: Point) {
      const f = clamp((172 - Math.hypot(at.x - SPIT.x, at.z - SPIT.z)) / 112, 0, 1);
      leaf.rotation.x = 1.36 * f * f * (3 - 2 * f);
    },
  };
}
