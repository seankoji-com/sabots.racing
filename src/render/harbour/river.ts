import { MeshBuilder } from "../environment/build";
import { hash } from "../environment/data";
import { GRANITE, INK, RIVET, WHITE, site } from "./site";

// The chart draws two long, narrow wetland islands in Homebush Bay.
// Shape the corroded plating inboard of each outline. The new growth
// between their frames draws with the rest of the bank's trees.
export function shipwrecks() {
  const b = new MeshBuilder();
  for (const [x, z, angle, length, beam] of [[-8267, 101, 2, 49, 8.9], [-8257, 100, -2, 38, 6.8]]) {
    const { at, bar, box } = site(x, z, angle, b);
    const point = (k: number, side: number, bottom = false) => {
      const u = k / 16 - .5, bow = (2 * u) ** 4;
      const broken = k > 3 && k < 13 && hash(x, side * k) < .3;
      const h = 1.91 + 1.34 * bow - (broken ? 1.47 : 0) + .44 * hash(k, x);
      return at(side * beam * .5 * (1 - .87 * bow) * (bottom ? .86 : 1), bottom ? -1 : h, u * length);
    };
    for (const s of [-1, 1]) {
      for (let k = 0; k < 16; k++) {
        const a = point(k, s), d = point(k + 1, s);
        const paint = [0x934f2c, 0x723c2a, 0x803c24, 0x492b21][Math.floor(hash(x, k) * 4)];
        b.quad(a, d, point(k + 1, s, true), point(k, s, true), paint);
        bar(a, d, .17, 0xc0723f);
        if (k % 2) bar(a, point(k, s, true), .16, 0x643626);
        if (k % 5 === 2) bar(a, point(k, -s), .21, 0x532c20);
      }
      // The winch, a pair of bitts and the old bollards above the sheer.
      box(s * .87, 2.42, length * .354, .45, 1.45, .5, 0x673b2c);
      box(s * .87, 3.14, length * .354, .65, .24, .67, 0xae6843);
    }
    for (const k of [0, 16])
      b.quad(point(k, -1), point(k, 1), point(k, 1, true), point(k, -1, true), 0x773c2b);
    box(0, 1.2, 0, beam * .76, 1.22, length * .73, 0x382b22);
    box(0, 2, -length * .3, beam * .47, 2.75, 3.8, 0x77452e, 0x442b24);
    bar(at(-2, 3.22, -length * .3), at(2, 3.22, -length * .3), .64, 0x4d2c1e);
  }
  return b;
}

// High-rise groups beyond the extent of the central Sydney tower
// survey. Their footprints and heights are estimates. Bands and fins
// are flat strips, with stepped crowns that read from across the bays.
function apartments(b: MeshBuilder, places: number[][], fine: boolean) {
  for (const [x, z, w, h, d, a] of places) {
    const { box, at } = site(x, z, a, b);
    const blue = hash(x, z) > .5 ? 0x527186 : 0x42616d;
    const concrete = hash(z, x) > .4 ? 0xd7d2c6 : 0xa19790;
    box(0, h / 2, 0, w, h, d, blue, concrete);
    box(0, h + 2, 0, w * .68, 4.5, d * .74, RIVET, WHITE);
    box(w * .19, h + 4.2, 0, w * .17, 2.1, d * .58, concrete);
    for (const s of [-1, 1]) {
      const side = s * (w / 2 + .08), end = s * (d / 2 + .08);
      box(side * .68, h / 2, end, w * .25, h + 1, 1.46, concrete);
      box(side, h * .43, end * .26, 1.57, h * .86, d * .37, concrete);
      for (let y = h - .28; y > 6; y -= fine ? 3.28 : 6.56) {
        const top = y + (fine ? .85 : 1.6);
        b.quad(at(side, y, -end), at(side, y, end), at(side, top, end), at(side, top, -end), concrete);
        b.quad(at(-side, y, end), at(side, y, end), at(side, top, end), at(-side, top, end), concrete);
      }
    }
  }
}

export function rhodes(fine: boolean) {
  const b = new MeshBuilder();
  apartments(b, [
    [-7810, 1270, 47, 58, 34, 29], [-7750, 1197, 53, 83, 36, 31], [-7590, 1170, 38, 114, 42, 26],
    [-7690, 1175, 52, 74, 33, 25], [-7651, 1033, 41, 126, 44, 21], [-7750, 965, 52, 86, 38, 17],
    [-7690, 890, 47, 94, 36, 20], [-7580, 935, 62, 66, 45, 20], [-7915, 990, 42, 45, 28, 9],
    [-7920, 888, 64, 39, 33, 3], [-7930, 762, 63, 48, 36, 3],
  ], fine);
  return b;
}

export function parramatta(fine: boolean) {
  const { at, b, box, bar } = site(-14763, 2595, 54);
  // Steps at Charles Street Square drop towards the river. Each tread
  // returns into the bank so a change in the terrain grid exposes no gaps.
  for (let i = 0; i < 10; i++) {
    const y = 2.75 + i * .68;
    box(0, y / 2, 14 - i * 2.33, 43 - i * 1.4, y, 3.7, i % 3 ? GRANITE : 0xb78257, 0xd7c3a4);
    box(0, y, 15.88 - i * 2.33, 43 - i * 1.4, .14, .45, 0xedd7af);
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 6; j++) {
      const u = s * (19 - 1.25 * j), z = 14 - 4 * j;
      bar(at(u, 1.6, z), at(u, 4 + 1.18 * j, z), .113, INK);
    }
    bar(at(s * 19, 4, 14), at(s * 12.75, 9.9, -6), .18, RIVET);
  }
  box(0, 9.3, -15, 56, 1.4, 12, GRANITE);
  for (const x of [-22, -8, 8, 22]) {
    box(x, 12, -14, .43, 5, .49, INK);
    box(x, 14.5, -14, 13.6, .38, 6.74, 0x875e3d, WHITE);
  }
  apartments(b, [
    [-14885, 2530, 39, 118, 47, 6], [-14930, 2447, 57, 128, 43, 7], [-14960, 2620, 46, 93, 39, 11],
    [-15130, 2660, 44, 86, 46, 7], [-15180, 2800, 38, 137, 67, 18], [-15210, 2300, 55, 178, 52, 10],
    [-15400, 2760, 47, 159, 62, 17], [-15650, 2600, 64, 117, 43, 8],
  ], fine);
  return b;
}
