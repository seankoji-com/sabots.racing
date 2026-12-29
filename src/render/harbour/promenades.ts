import { MeshBuilder } from "../environment/build";
import { gable } from "./dockyards";
import { GRANITE, INK, RED, RIVET, STEEL, WHITE, site } from "./site";
import { sign } from "./wharves";

const TEAL = 0x14645b, GLASS = 0x324c54, OCHRE = 0xe39c38, CANVAS = 0xe6dbb9;
type Site = ReturnType<typeof site>;

function rotunda({ at, b, bar }: Site, floor: number, r: number, roof: number) {
  b.cylinder(at(0, 0, 0), r + .6, floor, GRANITE, 12);
  b.cylinder(at(0, floor, 0), r + .2, .25, WHITE, 12);
  const eaves = floor + 3.56;
  for (let i = 0; i < 12; i++) {
    const post = (i: number, y: number) => at(r * Math.cos(i * Math.PI / 6), y, r * Math.sin(i * Math.PI / 6));
    bar(post(i, floor), post(i, eaves), .19, WHITE);
    bar(post(i, eaves), post(i + 1, eaves), .34, WHITE);
    if (i % 3) bar(post(i, floor + 1.1), post(i + 1, floor + 1.1), .11, WHITE);
  }
  b.cylinder(at(0, eaves, 0), r + 1, 2.2, roof, 12, r * .39);
  b.cylinder(at(0, eaves + 2.19, 0), r * .35, .83, WHITE, 12);
  b.cylinder(at(0, eaves + 3.02, 0), r * .48, 1.3, roof, 12, .1);
  b.cylinder(at(0, eaves + 4.22, 0), .08, 1.45, WHITE);
}

function verandah(front: Site, base: number, w: number, bays: number, paint: number, roof: number) {
  const { box } = front;
  box(0, base / 2, 0, w + 2, base, 18, 0x94816b, CANVAS);
  box(0, base + 2.66, 0, w - 2, 5.4, 12, paint);
  gable(front, 0, base + 5.36, 0, w - 2, 13, 3.1, paint, roof);
  for (const s of [-1, 1]) {
    box(0, base + 4.07, s * 7.49, w + 2, .31, 4.85, roof);
    box(0, base + 1.03, s * 9, w, .14, .15, WHITE);
    for (let i = 0; i <= bays; i++) {
      const x = (i / bays - .5) * w;
      box(x, base + 2, s * 8.91, .21, 4.08, .21, WHITE);
      if (i < bays) box(x + w / (2 * bays), base + 1.92, s * 6.11, w / bays * .55, 3.56, .32, GLASS);
    }
  }
}

export function cabaritaPark() {
  const pavilion = site(-4756, -572, 0);
  rotunda(pavilion, 17.6, 6.9, 0x435f59);
  const { b, box } = site(-4816, -555, 16, pavilion.b);
  // Path, pergola and picnic tables in the break between the trees.
  for (const x of [-9, 0, 9]) {
    box(x, 19.6, 0, 8.81, .32, 6, TEAL, 0x7e9384);
    for (const s of [-1, 1]) {
      box(x + 4 * s, 17.39, 0, .25, 4.42, .25, WHITE);
      box(x, 16.64, s * .76, 3.3, .21, .38, 0x9a7351);
    }
    box(x, 17.19, 0, 3.3, .2, .92, 0xc19360);
    box(x, 16.29, 0, .56, 1.8, .56, STEEL);
  }
  return b;
}

export function roddIsland() {
  const hall = site(-1548, -2929, 215);
  verandah(hall, 4.36, 28, 7, 0xf3ddb5, 0x54776a);
  rotunda(site(-1519, -2942, 0, hall.b), 3.8, 4.65, 0x963b31);
  return hall.b;
}

export function sharkIsland() {
  const gazebo = site(8090, -2317, 0);
  rotunda(gazebo, 4, 7, 0x6c876c);
  return gazebo.b;
}

export function snapperIsland() {
  const front = site(-280, -1673, -51);
  verandah(front, 3.83, 33, 8, 0xe4dfcc, 0x5f7f73);
  const flag = site(-257, -1645, 34, front.b);
  flag.b.cylinder(flag.at(0, 2, 0), .3, 19, WHITE, 8, .12);
  flag.box(0, 16, 0, 11, .19, .23, WHITE);
  for (const s of [-1, 1]) {
    flag.bar(flag.at(0, 20, 0), flag.at(s * 5.4, 16, 0), .058);
    flag.bar(flag.at(s * 5.4, 16, 0), flag.at(s * 3, 2.6, 0), .07);
  }
  return front.b;
}

export function balmoral() {
  const b = new MeshBuilder();
  rotunda(site(7521, 1504, 0, b), 5, 5.8, 0x62766f);
  // The white colonnade between the beach and the rocky point.
  const walk = site(7585, 1540, 78, b);
  walk.box(0, 3.14, 0, 5, 1.17, 78, GRANITE, WHITE);
  for (const s of [-1, 1]) {
    walk.box(s * 2.4, 4.86, 0, .48, .35, 78, WHITE);
    for (let j = -10; j <= 10; j++) walk.box(s * 2.4, 3, j * 3.76, .7, 4.45, .7, WHITE);
  }
  const pavilion = site(7684, 1088, 42, b);
  verandah(pavilion, 2.61, 21, 7, WHITE, 0x396a68);
  return b;
}

export function watsonsBay() {
  const hotel = site(10354, -640, -71);
  const { box, at, b, bar } = hotel;
  box(0, 4.85, 0, 54, 9.7, 22, 0xede3cc);
  box(0, 11.46, -3, 48, 5.73, 16, WHITE);
  box(0, 14.51, -3, 49.5, .71, 17, 0xfaf1dc, 0x7e8071);
  box(0, 13.25, -3, 48.6, .5, 16.5, 0xb4a68e);
  // The beach falls away under the parasols. Carry the timber
  // terrace back into the sand and wrap the verandah round the ends.
  box(0, 1.24, 15.71, 43, 2.96, 10.91, 0x8e7359, 0xc9b696);
  for (const s of [-1, 1]) {
    for (let j = -2; j <= 2; j++) {
      const pane = (x: number, y: number, z: number) => at(x * s, y, j * 4 + z);
      for (const h of [4.03, 7.51])
        b.quad(pane(27.06, h - 1.35, -1.41), pane(27.06, h - 1.35, 1.41),
          pane(27.06, h + 1.35, 1.41), pane(27.06, h + 1.35, -1.41), GLASS);
      if (j < 2) box(s * 24, 11.71, j * 4 - 1, .22, 2.45, 2.76, GLASS);
    }
    box(27.09 * s, 5.79, 0, .86, .38, 22.45, WHITE);
    box(27.09 * s, 9.54, 0, .86, .38, 22.45, WHITE);
    box(21.33 * s, 3.76, 16.2, .14, .14, 9.93, WHITE);
    for (let j = 0; j < 5; j++) box(21.33 * s, 3.21, 11.37 + j * 2.4, .15, 1.03, .15, WHITE);
  }
  for (let i = -5; i <= 5; i++) {
    box(i * 4.13, 11.71, 5.08, 3.32, 2.45, .28, GLASS);
    box(i * 4.68, 7.51, 11.09, 3.91, 3.14, .36, GLASS);
    box(i * 4.68, 3.95, 11.09, 3.91, 3.51, .36, GLASS);
    box(i * 4.68, 7.5, 13.44, .22, 3.84, .22, WHITE);
    if (i % 2) continue;
    const x = i * 4.2;
    b.cylinder(at(x, 2.68, 17), .072, 3.2, WHITE);
    box(x, 3.54, 16.7, 3.4, .15, 1.09, 0x886345, 0xede4ce);
    box(x, 3.11, 16.7, .55, .86, .68, STEEL);
    for (let j = 0; j < 10; j++) {
      const p = (k: number) => at(x + 3.5 * Math.cos(k * Math.PI / 5), 4.55, 17 + 3.5 * Math.sin(k * Math.PI / 5));
      b.tri(p(j), p(j + 1), at(x, 5.84, 17), j % 2 ? WHITE : 0x276f8c);
    }
  }
  for (const h of [5.79, 9.54]) box(0, h, 12.35, 55, .38, 4.5, WHITE);
  for (const h of [6.43, 6.94]) box(0, h, 13.98, 54, .14, .17, WHITE);
  // Red and white canvas awnings on the lower dining terrace.
  const cafe = site(10344, -712, -93, b);
  cafe.box(0, 3.47, 0, 22, 6.85, 12, WHITE);
  cafe.box(0, 4.58, 6.1, 21, 3.7, .26, GLASS);
  cafe.box(0, .48, 8.07, 21.43, 1.96, 4.36, 0x714c34, 0xbc946d);
  cafe.box(0, 2.48, 10.1, 21, .13, .15, WHITE);
  for (const s of [-1, 1]) {
    cafe.box(s * 11.08, 4.42, .7, .29, 3.53, 9.2, GLASS);
    for (const k of [-1, 0, 1]) cafe.box(s * 11.27, 4.42, .7 + k * 2.82, .19, 3.6, .2, WHITE);
  }
  gable(cafe, 0, 6.81, 0, 22, 12, 3.07, WHITE, 0x80564a);
  for (let j = -10; j <= 10; j++) {
    const a = cafe.at(j - .5, 6.53, 6.4), d = cafe.at(j - .5, 5.4, 10);
    b.quad(a, d, cafe.at(j + .5, 5.4, 10), cafe.at(j + .5, 6.53, 6.4), j % 2 ? RED : WHITE);
    if (j % 3 === 0) bar(d, cafe.at(j - .5, 1.4, 10), .12, WHITE);
  }
  return b;
}

/** Enclosed bathing area along the exact length of the charted jetty.
 * Both outer faces remain solid. The existing water shows between rails. */
export function cliftonBaths(fine: boolean) {
  const { b, box, at, bar } = site(7691, -268, 140);
  for (const side of [-1, 1]) {
    box(side * 12.44, 1.17, 0, 3.05, .43, 120.6, 0x705440, 0xb9a58d);
    box(0, 1.23, side * 58.65, 27.9, .41, 3.1, 0x685342, 0xb9a58d);
    box(side * 13.8, 2.5, 0, .1, .12, 120.2, WHITE);
    for (let i = -10; i <= 10; i++) {
      b.cylinder(at(side * 13.7, -1.14, i * 6), .21, 4.24, 0x695143, 6, .19, WHITE);
      if (fine && i < 10) bar(at(side * 13.7, -.15, i * 6), at(side * 13.7, 1.2, i * 6 + 6), .11);
    }
    for (let i = -2; i <= 2; i++) {
      b.cylinder(at(i * 4.71, -1.14, side * 59.95), .22, 4.21, 0x5c4a3b, 6, .18, WHITE);
      box(i * 4.71, 2.05, side * 59.95, .57, .2, .51, WHITE);
    }
    box(0, 2.6, side * 59.93, 27.8, .14, .16, WHITE);
  }
  for (let i = -1; i <= 1; i++) {
    const x = 6.03 * i;
    for (let j = -12; j < 13; j++)
      box(x, .19, j * 4.3, .17, .19, 4.3, j % 3 ? WHITE : RED);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 3.6;
    b.cylinder(at(x, 1.4, 58.1), .055, 5.8, WHITE);
    b.tri(at(x, 7.16, 58), at(x, 5.6, 58), at(x + 2.65, 6.17, 58.19), i % 2 ? RED : OCHRE);
  }
  return b;
}

export function bradleysHead() {
  const { at, b, box, bar } = site(7043, -1796, 192);
  // A fan of sandstone steps around the headland, below the memorial mast.
  const p = (i: number, r: number, h: number) =>
    at(Math.sin(i * .125) * r, h, Math.cos(i * .125) * r - 16);
  for (let row = 0; row < 8; row++) {
    const r = 31 - row * 1.78, h = 2.5 + row * .55;
    for (let j = -9; j <= 8; j++) {
      b.quad(p(j, r, h - 1.5), p(j + 1, r, h - 1.5), p(j + 1, r, h), p(j, r, h), 0xaa8e6b);
      b.quad(p(j, r, h), p(j + 1, r, h), p(j + 1, r - 1.95, h), p(j, r - 1.95, h), 0xd1b690);
    }
  }
  b.cylinder(at(0, 1, -6), 5.73, 6.4, GRANITE, 12, 4.53, WHITE);
  b.cylinder(at(0, 7.39, -6), .84, 31, 0xb3b9b8, 9, .31);
  b.cylinder(at(0, 38.29, -6), .24, 8.2, RIVET, 8, .07);
  b.cylinder(at(0, 26.5, -6), 2.1, 1.61, STEEL, 12, 2.31);
  for (const [h, span] of [[20, 12], [32, 9], [37.5, 6.5]]) {
    box(0, h, -6, span * 2, .26, .29, RIVET);
    for (const s of [-1, 1]) {
      bar(at(s * span, h, -6), at(0, h + 6.8, -6), .067, STEEL);
      bar(at(s * span, h, -6), at(s * 3.7, 7.6, -6), .057, STEEL);
    }
  }
  return b;
}

export function* lunaPark(fine: boolean) {
  const gate = site(3765, -1302, 231);
  const { b, at, box, bar } = gate;
  const navy = 0x163d55, coral = 0xc73530;
  site(3740, -1293, 141, b).box(0, 1.47, 0, 5, 3.44, 30, GRANITE, 0xc9bba6);
  box(0, 7.05, 0, 27, 12.89, 6.2, navy);
  // A golden sunburst with the entry arch worked into its smile.
  const disc = (x: number, y: number, z: number, w: number, h: number, paint: number) => {
    const edge = (i: number) => at(x + w * Math.cos(i * Math.PI / 12), y + h * Math.sin(i * Math.PI / 12), z);
    for (let i = 0; i < 24; i++) b.tri(edge(i), edge(i + 1), at(x, y, z + .36), paint);
  };
  for (let k = 0; k < 22; k++) {
    const ray = (j: number, r: number) => at(r * Math.cos(j * Math.PI / 11), 12.64 + r * Math.sin(j * Math.PI / 11), 3.25);
    if (k < 15 || k > 17) b.tri(ray(k, 9), ray(k + 1, 9), ray(k + .5, 13.79), k % 2 ? OCHRE : coral);
  }
  disc(0, 12.64, 3.42, 10.39, 10.19, 0xfac363);
  disc(0, 6.77, 4, 7.91, 4.95, coral);
  disc(0, 6.45, 4.38, 6.92, 4.52, WHITE);
  disc(0, 5.77, 4.76, 6.58, 3.95, INK);
  box(0, 4.01, 5.1, 12.87, 3.69, .32, INK);
  // Set the ticket gates back in the shadow, with gold rails and
  // scalloped canopies under the arch.
  box(0, 2.42, 6.85, 13.4, 1.52, 6.3, GRANITE, CANVAS);
  for (let j = -3; j <= 3; j++) {
    const x = 1.62 * j;
    box(x, 3.81, 5.95, .21, 1.51, 1.84, OCHRE);
    box(x, 4.55, 5.95, .32, .22, 1.89, WHITE);
    box(x, 6.63, 5.82, 1.61, .35, 1.47, j % 2 ? coral : OCHRE);
    b.tri(at(x - .8, 6.48, 6.55), at(x + .8, 6.48, 6.55), at(x, 5.82, 6.55), j % 2 ? OCHRE : coral);
  }
  disc(0, 12.95, 4.21, 1.4, 1.38, coral);
  box(0, 22.72, 4.56, 23, 4.32, .49, navy);
  sign(gate, "LUNA PARK", 21.67, 4.97, 2.14, WHITE);
  for (const y of [20.63, 24.77]) {
    box(0, y, 4.88, 23, .26, .23, OCHRE);
    if (fine) for (let j = -11; j <= 11; j++)
      b.quad(at(j, y + .21, 5.02), at(j + .21, y, 5.02), at(j, y - .21, 5.02), at(j - .21, y, 5.02), WHITE);
  }
  for (const s of [-1, 1]) {
    disc(7.48 * s, 10.36, 4, 1.8, 1.6, 0xea6943);
    disc(3.81 * s, 15.78, 4, 2.29, 2.66, WHITE);
    disc(3.61 * s, 15.5, 4.46, 1.2, 1.64, navy);
    disc(3.28 * s, 16.23, 4.87, .45, .45, WHITE);
    bar(at(1.85 * s, 18.76, 4.12), at(s * 4.34, 19.45, 4.14), .57, navy);
    bar(at(4.34 * s, 19.45, 4.14), at(s * 6.12, 18.11, 4.14), .51, navy);
    const u = s * 14.21;
    box(u, 13.8, -.12, 4.41, 26, 5, WHITE);
    box(u, 14.8, 2.49, 2.41, 22.8, .25, coral);
    box(u, 14.8, 2.66, .85, 22.8, .21, OCHRE);
    for (let j = 0; j < 6; j++) box(u, 24 + j * 1.04, 0, 6.69 - j * .67, .65, 6 - j * .66, j % 2 ? coral : OCHRE);
    b.cylinder(at(u, 29, 0), 1.65, 6.6, coral, 8, .09);
    b.cylinder(at(u, 35.39, 0), .35, .71, OCHRE);
  }
  yield;
  const top = site(3725, -1201, -106, b);
  top.b.cylinder(top.at(0, 28, 0), .15, 6.13, WHITE, 6);
  top.b.tri(top.at(0, 34.03, 0), top.at(0, 30.33, 0), top.at(6.24, 32.31, -.54), coral);
  top.b.cylinder(top.at(0, 1, 0), 19.26, 10, WHITE, 24);
  for (let j = 0; j < 24; j++) {
    const edge = (i: number) => top.at(21 * Math.cos(i * Math.PI / 12), 11, 21 * Math.sin(i * Math.PI / 12));
    b.tri(edge(j), edge(j + 1), top.at(0, 29, 0), j % 2 ? coral : CANVAS);
    const stripe = (i: number, h: number) => top.at(19.49 * Math.cos(i * Math.PI / 12), h, 19.49 * Math.sin(i * Math.PI / 12));
    if (j % 2) b.quad(stripe(j, 2), stripe(j + 1, 2), stripe(j + 1, 11), stripe(j, 11), coral);
    b.tri(edge(j), edge(j + 1), stripe(j + .5, 9.46), j % 2 ? OCHRE : navy);
  }
  top.box(0, 5.1, 19.6, 9, 6.25, 2, navy);
  for (let i = -3; i <= 3; i++) top.box(i * 1.6, 8.24, 20.73, 1.61, .49, 4.66, i % 2 ? OCHRE : coral);
  yield;
  // A train of steeply banked rises along the shore.
  const track = site(3692, -1155, -10, b), n = fine ? 56 : 35;
  const rail = (i: number, side: number) => {
    const a = i * 2 * Math.PI / n;
    return track.at((17 + side) * Math.cos(a), 14 + 6 * Math.sin(a * 2) + 5 * Math.cos(a * 3), 46 * Math.sin(a));
  };
  for (let i = 0; i < n; i++) {
    for (const s of [-1.3, 1.3]) bar(rail(i, s), rail(i + 1, s), .51, s > 0 ? coral : OCHRE);
    bar(rail(i, -1.3), rail(i, 1.3), .38, navy);
    if (i % 2) continue;
    const p = rail(i, 0);
    bar(p, p.clone().setY(1), .63, TEAL);
    bar(p, rail(i + 2, 0).setY(1), .37, TEAL);
  }
  return b;
}
