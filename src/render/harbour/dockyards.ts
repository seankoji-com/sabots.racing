import { MeshBuilder } from "../environment/build";
import { GRANITE, INK, RIVET, STEEL, STONE, WHITE, site } from "./site";
import { sign } from "./wharves";

const BRICK = 0x995442, ZINC = 0x909ea0, OXIDE = 0x7a3932, GLASS = 0x334d57, CREAM = 0xe0cfa8;
type Site = ReturnType<typeof site>;

// The pitches and the two end triangles are shared by sheds, boathouses
// and the shore buildings. The leading ridge runs out towards the water.
export function gable({ at, b }: Site, x: number, y: number, z: number, w: number, d: number, rise: number,
    end: number, sheet: number) {
  for (const s of [-1, 1]) {
    const front = z + s * d / 2;
    b.tri(at(x - w / 2, y, front), at(x, y + rise, front), at(x + w / 2, y, front), end);
    b.quad(at(x + s * (w / 2 + .55), y - .14, z + d / 2 + .5), at(x, y + rise, z + d / 2 + .5),
      at(x, y + rise, z - d / 2 - .5), at(x + s * (w / 2 + .55), y - .14, z - d / 2 - .5), sheet);
  }
}

/** Two-storey timber wool wharves. Side windows and piles are flat strips
 * and boxes within this single mesh. There is no per-window scene node. */
function finger(front: Site, length: number, width: number, label: string, siding: number, roof: number, fine: boolean) {
  const { at, box, bar, b } = front;
  const half = width * .5, shed = length - 15, end = -9;
  box(0, 1.22, -length / 2, width + 7, 2.75, length, 0x716252, 0xbfae91);
  box(0, 8.15, end - shed * .5, width, 11.2, shed, siding);
  const bays = Math.floor(shed / (fine ? 7.4 : 12));
  for (const side of [-1, 1]) {
    const x = side * width / 4;
    gable(front, x, 13.72, end - shed / 2, width / 2, shed, 3.17, siding, roof);
    box(x, 15.82, end - shed / 2, 2.6, 2.4, shed * .87, GLASS, GRANITE);
    box(x, 17.15, end - shed / 2, 3, .42, shed * .89, roof);
    for (const dir of [-1, 1]) bar(at(x + dir * width * .25, 13.59, end + .65),
      at(x, 16.92, end + .65), .29, WHITE);
    for (const h of [4.89, 11.25]) {
      const u = (half + .04) * side;
      b.quad(at(u, h - 1.52, end), at(u, h + 1.52, end), at(u, h + 1.52, end - shed),
        at(u, h - 1.52, end - shed), GLASS);
      box(x, h, end + .07, half - 1, 2.95, .16, GLASS);
    }
    for (let i = 0; i <= bays; i++) {
      const run = end - shed * i / bays, u = (half + .15) * side;
      b.quad(at(u, 2.55, run - .42), at(u, 13.66, run - .42), at(u, 13.66, run + .42), at(u, 2.55, run + .42), siding);
      if (fine) box((half + 3.2) * side, 1.7, run, .72, 4.65, .72, 0x493d36, WHITE);
    }
    box(half * side, 8.07, end - shed / 2, 3.84, .48, shed, 0x625448, GRANITE);
    box((half + 1.8) * side, 9.26, end - shed / 2, .18, .16, shed, WHITE);
    for (let i = -2; i <= 2; i++) box(x + i * width * .08, 8.1, end + .21, .32, 11.1, .24, WHITE);
    box(x, 8.01, end + 1.2, half, .5, 2.6, 0x7b5f4e, GRANITE);
    if (fine) {
      box(x, 4.43, end + 1, 4.5, 3.65, 2, 0x3c474b);
      box(x, 6.46, end + 2, 5.68, .28, 4, OXIDE);
    }
  }
  box(0, 11.13, end + .51, 11, 4.86, .58, 0x303f42);
  sign(front, label, 9.55, end + .9, 3.21, WHITE);
  for (let i = -3; i <= 3; i++) {
    box(i * (width + 5) / 6, 1.65, -.18, .81, 5.32, .86, 0x4b4037);
    box(i * (width + 5) / 6, 4.35, -.18, .87, .42, .92, WHITE);
  }
}

export function* walshBay(fine: boolean) {
  const b = new MeshBuilder();
  for (const [x, z, length, number, paint, roof] of [
    [3378, -1850, 172, 2, 0x947059, 0x909494], [3284, -1898, 181, 4, 0x8e6353, 0x7f888a],
    [3188, -1952, 200, 6, 0xc4c3b4, 0x6a7878], [3096, -2010, 146, 8, 0x9d755f, 0x899293],
  ]) {
    finger(site(x, z, -19.3, b), length, 28, number + " " + (number + 1), paint, roof, fine);
    yield;
  }
  return b;
}

export function fingerWharf(fine: boolean) {
  const pier = site(4821, -3189, 25.85);
  finger(pier, 353, 51, "6 7", 0xaca395, 0x73838a, fine);
  // Twin rows of roof lights along the long central street.
  for (const s of [-1, 1]) {
    pier.box(s * 14, 17.72, -179, 14, 2.45, 253, 0x556c70, 0xc1c8c1);
    for (let i = 0; i < 8; i++) pier.box(s * 14, 19.3, -80 - i * 29, 9, .94, 16, GLASS, ZINC);
  }
  return pier.b;
}

// Working sheds with alternating skylights, brick pilasters, high glass
// and rolling doors. 'base' is the height of the yard, in harbour metres.
function hall(front: Site, base: number, width: number, length: number, height: number, bays: number, paint: number, roof: number) {
  const { at, b, box } = front;
  const w = width / bays, half = length / 2, top = base + height;
  box(0, (top - .45) * .5, 0, width, top + .45, length, paint);
  for (let k = 0; k < bays; k++) {
    const x = -width / 2 + (k + .5) * w;
    gable(front, x, top, 0, w, length, w * .2, paint, roof);
    box(x, top + w * .18, 0, w * .23, w * .12, length * .83, GLASS, ZINC);
    for (const s of [-1, 1]) {
      box(x, top - height * .22, s * (half + .08), w * .83, height * .27, .23, GLASS);
      box(x, base + height * .26, s * (half + .14), w * .52, height * .52, .38, k % 2 ? 0x556568 : INK);
      box(x, base + height * .54, s * (half + .87), w * .69, .27, 2.42, STONE);
      for (let i = -2; i <= 2; i++) {
        const p = x + .143 * w * i, f = s * (half + .23);
        b.quad(at(p - .13, top - .37 * height, f), at(p + .13, top - .37 * height, f),
          at(p + .13, top - .07 * height, f), at(p - .13, top - .07 * height, f), CREAM);
      }
    }
  }
  for (const s of [-1, 1]) {
    box(s * width / 2, top - height * .28, 0, .25, height * .33, length - 1.3, GLASS);
    const n = Math.ceil(length / 7.5);
    for (let j = 0; j <= n; j++)
      box(s * width / 2, (base + top) / 2, length * (j / n - .5), .7, height, .57, paint);
  }
}

function stack({ at, b }: Site, h: number, r: number, brick: number) {
  b.cylinder(at(0, 0, 0), r * 1.41, h * .22, brick, 12, r * 1.26);
  b.cylinder(at(0, h * .215, 0), r, h * .785, brick, 12, r * .59, INK);
  for (const height of [.23, .72, .9, .97]) {
    const w = r * (1.23 - height * .54);
    b.cylinder(at(0, h * height, 0), w, h * .017, height > .94 ? STONE : OXIDE, 12);
  }
}

export function* cockatooIsland(fine: boolean) {
  const b = new MeshBuilder();
  // The turbine and machine shops form the long ridged silhouette on
  // the western apron. The powerhouse stands beside the southern docks.
  hall(site(20, -1119, -7, b), 2.36, 73, 115, 14.2, 4, 0xa59580, 0x849093);
  yield;
  hall(site(383, -1202, 66, b), 2.36, 44, 63, 12, 2, 0xb19579, 0xb6b7b0);
  hall(site(84, -1309, 180, b), 2.36, 63, 39, 13, 3, BRICK, 0x92918a);
  hall(site(284, -1317, 176, b), 2.36, 44, 43, 9, 3, 0xb5a891, ZINC);
  stack(site(131, -1305, 0, b), 47, 3.5, 0x984f37);
  yield;
  // Sandstone barracks, chimneys and a narrow covered verandah at the
  // edge of the plateau. The exposed cut catches the late afternoon sun.
  const top = site(222, -1105, -7, b);
  for (const x of [-60, 0, 58]) {
    top.box(x, 18.6, 0, 47, 9, 16, 0xc6a277);
    gable(top, x, 23.1, 0, 47, 16, 3, 0xbf9b70, 0x777873);
    for (const s of [-1, 1]) {
      top.box(x, 20.76, 9.8 * s, 48, .34, 4.5, 0x8e928c);
      top.box(x + s * 14, 24, 0, 1.69, 5.5, 2.14, BRICK);
      for (let i = -5; i <= 5; i++) {
        const u = x + i * 4.2;
        top.box(u, 19.1, s * 8.12, i % 3 ? 1.79 : 2.32, 3.59, .24, GLASS);
        if (fine) top.box(u, 18.9, s * 11.57, .21, 3.66, .21, CREAM);
      }
    }
  }
  yield;
  // Thin dark bedding planes run across the quarry cuts. Join adjacent
  // faces and bury the lip under the lawn above the sandstone.
  const cut = site(213, -1051, -7, b);
  const rock = [
    [1, 3, 0x906445], [5.23, 2, 0x694733], [5.61, 1.86, 0xcea377],
    [9.1, 2.34, 0xa47654], [10.2, 1.43, 0xc69b70], [14.83, 1.68, 0x81705a],
    [15.4, -.6, 0x716845], [15.22, -23, 0],
  ];
  const count = fine ? 28 : 16;
  const seam = (j: number, k: number) => {
    const [h, depth] = rock[k];
    return cut.at(-105 + 228 * j / count, h + Math.sin(j * .68) * .69 + .14 * Math.sin(k + j),
      depth + 1.2 * Math.cos(j * 3) + .54 * Math.sin(j * .5));
  };
  for (let j = 0; j < count; j++) {
    for (let k = 0; k < rock.length - 1; k++)
      b.quad(seam(j, k), seam(j + 1, k), seam(j + 1, k + 1), seam(j, k + 1), rock[k][2]);
  }
  yield;
  // Pairs of canvas tents along the north lawn.
  const camp = site(193, -1009, -9, b);
  for (let i = -8; i <= 11; i++) {
    const x = i * 8.38, z = (i % 2 ? 2 : -3) + 1.4 * Math.sin(i);
    camp.box(x, 2.3, z, 5.9, .33, 6.88, 0x75604d);
    camp.box(x, 3.16, z, 5.23, 1.41, 5.35, i % 3 ? 0xc6b799 : 0xbda784);
    gable(camp, x, 3.84, z, 5.24, 5.38, 1.55, CREAM, i % 3 ? 0xede4c9 : 0xcbaf83);
    const door = (u: number, h: number) => camp.at(x + u, h, z + 2.72);
    b.tri(door(-1.27, 2.47), door(0, 4.97), door(1.23, 2.47), i % 4 ? 0x483b34 : 0xae946b);
    if (fine) for (const s of [-1, 1]) {
      b.tri(door(0, 4.97), door(s * 1.24, 2.47), door(s * 1.82, 2.51), 0xdec494);
      camp.bar(door(s * 2.45, 3.91), camp.at(x + s * 3.63, 2.26, z + 4.14), .046, WHITE);
    }
  }
  return b;
}

export function whiteBay() {
  const centre = site(656, -3279, -21);
  const { b, box } = centre;
  hall(centre, 8, 81, 128, 36, 4, BRICK, 0x808380);
  box(0, 39, 0, 32, 19, 106, 0x8d4739, ZINC);
  for (const side of [-1, 1]) {
    const p = centre.at(51, 0, side * 32);
    stack(site(p.x, -p.z, 0, b), 82, 4.6, 0x935548);
  }
  return b;
}

export function silos() {
  const { at, b, box } = site(1317, -3220, -26);
  for (let i = -6; i <= 6; i++) for (const row of [-1, 1]) {
    b.cylinder(at(i * 12.8, 0, row * 6.37), 6.53, 42, 0xd2c7ad, 12, 6.53, STONE);
    b.cylinder(at(i * 12.8, 40.34, row * 6.37), 6.66, .77, 0x987759, 12);
  }
  box(0, 44.52, 0, 166, 5.35, 8, 0xc9bda4, ZINC);
  box(39, 26, 0, 24, 54, 25, 0xb8b4ac, GRANITE);
  box(39, 49.5, 0, 25, 2.72, 26, GLASS);
  return b;
}

export function goatIsland() {
  const b = new MeshBuilder();
  hall(site(2350, -1749, -96, b), 3, 62, 30, 8.5, 3, 0xad9b83, 0x737c7b);
  hall(site(2419, -1790, 164, b), 10, 30, 37, 7.5, 2, 0xc7ac88, 0x9e7560);
  return b;
}

export function spectacleIsland() {
  const b = new MeshBuilder();
  hall(site(-538, -1312, 155, b), 3.5, 40, 31, 8.2, 2, 0x96563e, 0x857970);
  hall(site(-481, -1281, 44, b), 3.5, 27, 29, 7.8, 2, 0xb39476, 0xaaa8a1);
  return b;
}

export function coalLoader() {
  const works = site(2212, -755, -80);
  const { at, b, box, bar } = works;
  box(0, 4.4, 0, 131, 9, 35, 0xa47c56, 0xa2a080);
  for (let i = -6; i <= 6; i++) {
    const x = i * 9.6, z = 17.61;
    box(x, 4.23, z, 6.9, 6.8, .24, 0x493b32);
    for (let j = 0; j < 7; j++) {
      const p = (j: number) => at(x + 3.58 * Math.cos(j * Math.PI / 7), 5 + 2.84 * Math.sin(j * Math.PI / 7), z + .16);
      bar(p(j), p(j + 1), .5, 0xba956c);
    }
    box(x, 10, 17, .23, 2.2, .24, RIVET);
  }
  for (const h of [9.62, 10.85]) box(0, h, 17, 131, .2, .25, STEEL);
  for (let i = -4; i <= 4; i++) box(i * 11, 9.3, 2, 8.8, .69, 16, 0x575b30);
  hall(site(2223, -707, -82, b), 9, 21, 19, 8.42, 1, 0x8c5944, 0x718789);
  return b;
}

// The large rectangle alongside Fleet Base East is already an obstruction.
// Replace its featureless deck with a moored ship and a strip of quay.
export function* gardenIsland(fine: boolean) {
  const ship = site(5491, -2862, -13.19);
  const { b, at, box, bar } = ship;
  const haze = 0x929fa6, top = 0xb1bec1, rail = 0x586772;
  box(-11.65, .57, 0, 4.7, 3.2, 176, RIVET, GRANITE);
  const hull = (i: number, s: number, y: number) => {
    const t = i / 22, beam = 1 - t ** 7;
    return at(1.7 + s * beam * (y < .3 ? 8.55 : 10.74), y + (y > 4 ? 3.3 * t ** 5 : 0), t * 156 - 78);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 22; i++) {
      for (const [lo, hi, paint] of [[-1.2, .26, INK], [.26, 6.7, haze]])
        b.quad(hull(i, s, lo), hull(i + 1, s, lo), hull(i + 1, s, hi), hull(i, s, hi), paint);
      b.quad(hull(i, s, 6.7), hull(i + 1, s, 6.7), hull(i + 1, 0, 6.7), hull(i, 0, 6.7), rail);
      if (fine) {
        bar(hull(i, s, 6.7), hull(i, s, 7.75), .09, top);
        bar(hull(i, s, 7.75), hull(i + 1, s, 7.75), .07, top);
      }
    }
    for (let i = -5; i <= 4; i++) box(1.7 + 8.64 * s, 12, i * 6.4, .4, 1.3, 2.18, INK);
    bar(at(1.7 + 4.6 * s, 21, 13), at(1.7 + .56 * s, 37, 13), .78, top);
    for (let j = 0; j < 3; j++) {
      const y = 28 + j * 3.73;
      bar(at(1.7, y, 13), at(1.7 + s * (8 - j), y, 13), .34, rail);
      bar(at(1.7, y - 4, 13), at(1.7 + s * (7 - j), y, 13), .23, rail);
    }
  }
  b.quad(hull(0, -1, -1), hull(0, 1, -1), hull(0, 1, 6.7), hull(0, -1, 6.7), haze);
  box(1.7, 10.16, -1, 17.16, 7, 82, haze, rail);
  box(1.7, 15.32, 15, 16.5, 4.53, 29, top);
  box(1.7, 18.51, 21, 18.6, 2.1, 19, GLASS);
  box(1.7, 19.81, 21, 19.32, .57, 20, top);
  for (let i = -4; i <= 4; i++) box(1.7 + i * 2.01, 18.5, 30.61, .17, 2.26, .27, top);
  for (const z of [-18, -5]) {
    b.cylinder(at(1.7, 13, z), 4.4, 8.7, haze, 8, 3.47);
    b.cylinder(at(1.7, 21.68, z), 3.57, 1.55, INK, 8, 3.2);
  }
  b.cylinder(at(1.7, 14, -33), 1.36, 14, top, 8, .78);
  b.cylinder(at(1.7, 27, -33), 2.66, 2.94, WHITE, 10, 1.1);
  b.cylinder(at(1.7, 20, 13), 1.25, 25, rail, 8, .19);
  box(1.7, 35, 13, 6.66, 2.53, 2.29, top);
  box(1.7, 42, 13, 9, .66, .61, INK);
  yield;
  const base = site(5360, -2660, -10, b);
  hall(base, 5, 67, 135, 14, 3, 0xb3997b, 0x888f90);
  hall(site(5374, -2803, -7, b), 7, 58, 87, 18, 3, 0x947762, 0x8a9a98);
  return b;
}
