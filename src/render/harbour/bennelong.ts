import type { Point } from "../../sim/math";
import { hash } from "../environment/data";
import type { Batch } from "./batch";

// The shore runs north from Circular Quay station, then turns east
// towards the Opera House. End points are on the mapped sea wall.
// Each span has its own number of floors above the public arcade.
const SPANS = [
  [3949, -2642, 3953, -2599, 11],
  [3953, -2599, 3959, -2530, 9],
  [3959, -2530, 3953, -2485, 6],
  [3953, -2485, 3960, -2444, 8],
  [3960, -2444, 3981, -2400, 6],
  [3981, -2400, 4008, -2378, 0],
  [4008, -2378, 4038, -2356, 0],
  [4038, -2356, 4066, -2318, 0],
  [4066, -2318, 4079, -2284, 0],
];
const CANVAS = [0xe4d4af, 0x167575, 0xd26c3f, 0x315164, 0xf6eecd];
const STONE = [0xdcbe92, 0xe8dbbd, 0xb37e59, 0xeee0cc, 0xd5b992];
const LIP = [0xe6d3b4, 0xfff3db, 0xd7b396, 0xf5eee5, 0xf8e6cb];

interface Frontage {
  deck: Batch; houses: Batch; trim: Batch; wall: Batch; people: Batch; sunshades: Batch;
  tree(x: number, z: number, y: number, h: number, seed: number, tile?: number): void;
}

// Reuse the district's instanced geometry. Far away only the stepped
// silhouette, terraced fronts and avenue of figs need to be legible.
export function promenade(at: Point, high: boolean, { deck, houses, trim, wall, people, sunshades, tree }: Frontage) {
  for (const [i, [x0, z0, x1, z1, floors]] of SPANS.entries()) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const length = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0);
    const c = Math.cos(a), s = Math.sin(a);
    const near = (x - at.x) ** 2 + (z - at.z) ** 2 < (high ? 735 : 480) ** 2;
    const X = (u: number, inland: number) => x + c * u + s * inland;
    const Z = (u: number, inland: number) => z + s * u - c * inland;
    const slab = (batch: Batch, u: number, y: number, inland: number,
      w: number, h: number, d: number, colour: number) =>
      batch.put(X(u, inland), y, Z(u, inland), w, h, d, a, colour);

    // The sandstone paving meets the top of the existing tidal wall.
    slab(deck, 0, 2.02, 9.6, length + 1, .64, 14.8, 0xdac7aa);
    const bays = Math.round(length / 7), span = length / bays;
    const colour = CANVAS[i % CANVAS.length];
    if (floors) {
      const top = 8 + 3.55 * floors, w = length - (i === 1 ? 8 : 10.8);
      const stone = STONE[i], lip = LIP[i], recess = i === 1 ? 2 : 1;
      const step = top - 3.55 * recess;
      const side = i % 2 ? -1 : 1;
      slab(wall, 0, 4.3, 26, length, 6.9, 24, 0xc19d74);
      slab(deck, 0, 4.7, 13.99, length - 1, 4.83, .5, 0x203f4c);
      slab(deck, 0, 7.56, 23, length + .19, .88, 26, stone);
      // Recessed windows sit behind continuous limestone balcony edges.
      const wings = Math.ceil(w / 20);
      for (let j = 0; j < wings; j++)
        slab(houses, w * ((j + .5) / wings - .5), (8 + step) / 2, 27, w / wings, step - 8, 23, 0xf0e5d2);
      const penthouse = w - 7.6;
      slab(deck, 0, (step + top) / 2, 29.5, penthouse, top - step, 18, 0x395a64);
      for (let j = 0; j <= penthouse; j += 4.3)
        slab(trim, j - penthouse / 2, (step + top) / 2, 20.5, .29, top - step, .58, stone);
      for (let k = 1; k <= recess; k++)
        slab(deck, 0, step + k * 3.55, 28, penthouse + 2, .39, 22, lip);
      slab(trim, side * w * .17, top + 1.1, 31, w * .33, 2, 8, 0xbfae99);

      // End bays have a projecting stair tower. A run of planter boxes
      // softens the terrace one or two storeys down from the roof.
      const core = side * (w * .5 - 2.9);
      slab(wall, core, (step + 8) / 2, 15.3, 4.6, step - 7.9, 5.7, stone);
      slab(trim, core, (step + 8) / 2, 12.44, 1.6, step - 9, .32, 0x32505b);
      for (let j = 0; j < wings; j++) {
        const u = w * ((j + .5) / wings - .5);
        slab(trim, u, step + .59, 15.2, 6.6, .83, 2.61, stone);
        tree(X(u, 15.2), Z(u, 15.2), step + .86, 3.85, hash(i, j + 18), j % 2);
      }
      for (let k = 1; k <= floors - recess; k++) {
        const y = 8 + k * 3.55;
        slab(trim, 0, y, 26.3, w + 1.8, .33, 26.5, lip);
        if (near) {
          slab(trim, 0, y - 2.97, 13.21, w + 1.62, .76, .26, i % 2 ? 0x50717a : 0x405864);
          // Wind screens, shade blinds and rooftop awnings open in bays.
          const shade = hash(k, i + 9);
          if (shade < .58)
            slab(trim, (shade - .29) * w, y - .77, 13.68, 4.5, 1.38, .16, shade < .32 ? colour : lip);
        }
      }
      for (let j = 0; j <= bays; j++) {
        const u = (j / bays - .5) * (length - 1.1);
        slab(trim, u, 4.72, 10.64, .77, 5.3, .88, stone);
        if (j % 3 === 0 || j === bays)
          slab(trim, u * (w - 1) / length, (8 + step) / 2, 14.63, .79, step - 8, 3.42, stone);
        if (near && j !== bays) {
          const awning = j % 4 === 3 ? 0xf4edda : colour;
          slab(trim, u + span * .5, 5.58, 10.26, span - .26, .28, 4.3, awning);
          slab(trim, u + span * .5, 5.36, 8.18, span - .23, .36, .14, awning);
        }
      }
    }

    for (let j = 0; j < bays; j++) {
      const u = (j + .5) * span - length / 2, r = hash(i, j);
      if (j % 3 === 0 || !floors) {
        const inset = floors ? 6.6 : 10.8;
        if (near) slab(wall, u, 2.52, inset, 4, .5, 2.8, 0xb79676);
        tree(X(u, inset), Z(u, inset), 2.29, (floors ? 6 : 10) + r * 4, r, j % 2);
      } else if (near) {
        sunshades.put(X(u, 6.11), 2.34, Z(u, 6.11), 1, .84, .97, a, colour);
      }
      if (near && (high ? r > .41 : r > .72)) {
        people.put(X(u, 3.43), 2.34, Z(u, 3.43), 1, 1, 1, a + r * 3, CANVAS[j % CANVAS.length]);
      }
    }
  }
}
