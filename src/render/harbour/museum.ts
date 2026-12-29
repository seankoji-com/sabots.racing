import { MeshBuilder } from "../environment/build";
import { GRANITE, INK, RIVET, STEEL, WHITE, site } from "./site";
import { sign } from "./wharves";

type Site = ReturnType<typeof site>;
const TEAK = 0x955730, SPAR = 0xbd8e4e, BAND = 0xedc15d, GREY = 0x98a5ad;

// Two very different sheers along the museum's mapped berths. Keep the
// timber ship's bowsprit, the destroyer's flare and the gangways inside.
function hull({ at, b, bar }: Site, timber: boolean) {
  const waterline = timber ? .53 : .38;
  const step = (i: number, side: number, y: number) => {
    const t = i / 22, aft = (1 - t) ** 4;
    const radius = (timber ? 5.3 : 5.45) * (1 - t ** (timber ? 5 : 3) - .36 * aft);
    const sheer = timber ? aft * 1.6 + .84 * t ** 5 : 2.4 * t ** 4;
    // Only the upper plating follows the sheer. Keep the boot stripe
    // parallel to the water, including where it wraps around the stern.
    return at(side * radius * (y < 0 ? .72 : 1), y + (y > waterline ? sheer : 0), (t - .5) * (timber ? 39 : 118));
  };
  const bands = timber ? [[-1, waterline, INK], [waterline, 3, TEAK], [3, 3.4, BAND], [3.4, 4.4, 0x24465c]]
    : [[-1, waterline, INK], [waterline, 4.4, GREY]];
  for (const s of [-1, 1]) for (let i = 0; i < 22; i++) {
    for (const [lo, hi, paint] of bands)
      b.quad(step(i, s, lo), step(i + 1, s, lo), step(i + 1, s, hi), step(i, s, hi), paint);
    b.quad(step(i, s, 4.4), step(i + 1, s, 4.4), step(i + 1, 0, 4.4), step(i, 0, 4.4), timber ? SPAR : RIVET);
    if (timber) bar(step(i, s, 4.4), step(i + 1, s, 4.4), .2, BAND);
  }
  for (const [lo, hi, paint] of bands)
    b.quad(step(0, 1, hi), step(0, -1, hi), step(0, -1, lo), step(0, 1, lo), paint);
}

function squareRigger(ship: Site, fine: boolean) {
  hull(ship, true);
  const { at, bar, b, box } = ship;
  box(0, 5.16, -15.4, 6.73, 2.26, 7.94, TEAK, SPAR);
  for (let i = -2; i <= 2; i++) box(i * 1.14, 5.57, -19.47, .86, .92, .23, INK);
  bar(at(0, 4.3, 13), at(0, 9.5, 31), .59, SPAR);
  for (const [along, height, spread] of [[-11.5, 28, 6.4], [-1, 39, 10.3], [10, 35, 8.4]]) {
    b.cylinder(at(0, 4.4, along), .46, height - 4.4, SPAR, 7, .17);
    b.cylinder(at(0, height * .59, along), 1.86, .54, INK, 8);
    for (const s of [-1, 1]) {
      bar(at(0, height, along), at(s * 4.6, 4.26, along - 4), .084, INK);
      for (let j = 0; j < (fine ? 5 : 2); j++)
        bar(at(0, height * .6, along), at(4.7 * s, 4.2, along + .9 - j * .74), .075, INK);
      for (const [fraction, width] of [[.51, 1], [.74, .78], [.9, .49]]) {
        const tip = at(s * spread * width, height * fraction, along);
        bar(at(0, height * fraction, along), tip, .32, TEAK);
        bar(at(0, height * fraction + .38, along), tip.clone().setY(tip.y + .25), .5, 0xd7c4a0);
        bar(at(0, height * (fraction + .1), along), tip, .081, INK);
        if (fine) bar(at(s * 3.7, 4.54, along - 5), tip, .056, INK);
      }
    }
  }
  bar(at(0, 39, -1), at(0, 35, 10), .108, INK);
  bar(at(0, 28, -11.5), at(0, 39, -1), .098, INK);
  bar(at(0, 35, 10), at(0, 9.5, 31), .096, INK);
  bar(at(0, 4.31, -19), at(0, 28, -11.5), .119, INK);
  for (let j = 0; j < 14; j++) {
    const p = (i: number) => at(0, 39 - i * .36 - 1.8 * Math.sin(i * Math.PI / 14), -1 + i * .8);
    b.tri(p(j), p(j + 1), p(j + .5).setY(p(j).y - 1.05), [0xc6362a, WHITE, 0x226298, BAND][j % 4]);
  }
}

function destroyer(ship: Site, fine: boolean) {
  hull(ship, false);
  const { at, box, b, bar } = ship;
  box(0, 6.13, -3, 9.74, 3.48, 66, GREY, STEEL);
  box(0, 9, 18, 9.21, 3.28, 17, GREY);
  box(0, 10.92, 21, 9.35, 1.27, 10, INK);
  box(0, 11.73, 21, 9.81, .49, 10.5, GREY);
  // The ship's side tapers rapidly at the bow. Follow its plating
  // with the two painted numerals, clear of the boot stripe below.
  for (const s of [-1, 1]) {
    const plate = (z: number, y: number) => at(s * (5.45 * (1 - (z / 118 + .5) ** 3) + .06), y, z);
    for (const z of [32, 35]) {
      bar(plate(z, 1.83), plate(z, 4.46), .39, INK);
      bar(plate(z, 4.46), plate(z + s * .64, 3.85), .37, INK);
    }
    box(s * 4.93, 7.74, -3, .16, .32, 66, RIVET);
    for (let i = -10; i <= 8; i++) {
      const p = (z: number, y: number) => at(s * 4.91, y, z + i * 3.18);
      b.quad(p(-.36, 6.36), p(.36, 6.36), p(.36, 7.03), p(-.36, 7.03), INK);
      if (fine) bar(p(0, 7.76), p(0, 8.84), .084, WHITE);
    }
    box(s * 4.91, 8.84, -3, .12, .1, 60, WHITE);
    for (const z of [-29, -14, 3]) {
      box(s * 4.98, 6.03, z, .31, 2.4, 1.29, RIVET);
      box(s * 5.16, 6.11, z, .19, 1.96, .93, 0xd2d6d2);
    }
  }
  if (fine) {
    // Signal flags, on a slack halyard between the two masts.
    const line = (u: number) => at(0, 23 - 3.65 * Math.sin(u * Math.PI), -15 + 25 * u);
    for (let j = 0; j < 15; j++) {
      const x = line(j / 15), y = line((j + 1) / 15);
      bar(x, y, .045, RIVET);
      b.tri(x, y, line((j + .54) / 15).setY(x.y - 1.75), [0xb43123, WHITE, BAND, 0x174b79][j % 4]);
    }
  }
  for (const z of [-23, 2]) {
    b.cylinder(at(0, 7.44, z), 2.63, 7.96, GREY, 9, 2.15);
    b.cylinder(at(0, 15.4, z), 2.18, 1.57, INK, 9);
    for (const s of [-1, 1]) {
      bar(at(s * 3.28, 7, z + 8), at(0, 23, z + 8), .45, STEEL);
      bar(at(0, 14, z + 8), at(s * 3.91, 18, z + 8), .24, STEEL);
    }
    box(0, 18, z + 8, 8.71, .27, .63, GREY);
    box(0, 22.8, z + 8, 6.62, 1.63, 1.12, RIVET);
    b.cylinder(at(0, 12, z + 8), .56, 16, STEEL, 6, .1);
  }
  for (const z of [-43, 34, 43]) {
    box(0, 6.13, z, 4.3, 3.37, 6.07, GREY, WHITE);
    for (const s of [-1, 1]) bar(at(s * .65, 6.2, z), at(s * .65, 8, z + 8 * Math.sign(z)), .25, RIVET);
  }
}

export function* maritimeMuseum(fine: boolean) {
  const b = new MeshBuilder();
  const berth = site(2738, -3489, 55.05, b);
  const stem = berth.at(-2, 0, 4);
  squareRigger(site(stem.x, -stem.z, 55.05, b), fine);
  yield;
  berth.box(9.43, 1.4, 0, 8.7, 1.69, 91.9, RIVET, GRANITE);
  for (let i = -5; i <= 5; i++) berth.b.cylinder(berth.at(13.52, -.85, i * 8.77), .32, 3.71, INK, 6);
  destroyer(site(2763, -3539, 45.08, b), fine);
  yield;
  const gallery = site(2644, -3544, 84, b);
  const { box, at, bar } = gallery;
  box(0, 8, 0, 86, 17, 91, 0x355265);
  for (let i = -10; i <= 10; i++) {
    const x = i * 4.1;
    box(x, 9.33, 45.71, .25, 15, .44, 0xc9d1cf);
    if (i > 5 || i < -5) {
      const flag = [0xe55532, 0xe7b948, 0x10777a, 0x4780ac][(i + 10) % 4];
      box(x, 11.11, 46.12, 3.56, 9.62, .26, flag);
      box(x, 8.25, 46.31, 3.57, .82, .15, WHITE);
      b.tri(at(x - 1.57, 10, 46.31), at(x + 1.57, 10, 46.31), at(x + .21, 14.75, 46.31), WHITE);
    }
  }
  box(0, 6.09, 46.86, 86.72, .49, 4.12, WHITE);
  box(0, 11.6, 46.18, 41, 8.18, .36, 0x13304a);
  sign(gallery, "MUSEUM", 9.4, 46.57, 4.77, WHITE);
  // Curved white gallery roofs run down towards the water.
  for (const side of [-1, 1]) {
    const roof = (i: number, edge: number) => {
      const t = i / 15;
      return at(side * 21 + edge * 22.3, 17.2 + 19 * Math.cos(t * 1.57), t * 96 - 47);
    };
    for (let i = 0; i < 15; i++) {
      b.quad(roof(i, -1), roof(i, 1), roof(i + 1, 1), roof(i + 1, -1), WHITE);
      for (const edge of [-1, 1]) {
        const a = roof(i, edge), d = roof(i + 1, edge);
        b.quad(a, d, d.clone().setY(16), a.clone().setY(16), 0x426274);
        bar(a, d, .74, 0xe8e9e5);
        if (edge === side) bar(a, a.clone().setY(4), .56, 0xd9e4e1);
      }
    }
    box(side * 21, 26.1, -47, 44, 20, 1, WHITE);
  }
  const light = site(2684, -3496, 0, b);
  b.cylinder(light.at(0, 1, 0), 3.55, 23, WHITE, 14, 1.67);
  b.cylinder(light.at(0, 24, 0), 2.47, 1.16, INK, 14);
  b.cylinder(light.at(0, 25.14, 0), 1.24, 2.24, 0x52778a, 12);
  b.cylinder(light.at(0, 27.36, 0), 1.38, 1.02, WHITE, 12, .27);
  return b;
}
