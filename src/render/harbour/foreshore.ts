// Stay on the land side of the same chart the helm uses. Work in runs of
// adjacent edges so a re-centre can reject whole headlands in one test.
import { clubGround } from "../../harbour/clubs";
import type { Point } from "../../sim/math";
import { hash } from "../environment/data";
import type { Batch } from "./batch";
import { nearClub, onHeads, type Ground } from "./terrain";
import { builtSite, bushPoint, shipyardRemains } from "./precincts";

const SHEDS = [0x54707a, 0x31716e, 0xa04633, 0x526253, 0xddd6bc, 0x56617f, 0x363e42];
export const CANVAS = [0xf24830, 0x13999c, 0xffba27, 0x3278b7, 0x4eaa8c, 0xec665a];
type Plant = (x: number, z: number, y: number, h: number, seed: number, tile?: number) => void;
interface Furniture {
  deck: Batch; pile: Batch; rock: Batch; wall: Batch; sheds: Batch;
  umbrellas: Batch; tenders: Batch; tree: Plant;
}

// The centre of an outer ring lies in water. Islands can have either
// winding. Reversing an edge here always puts the land on our left.
function runs(rings: number[][]) {
  const chunks = [];
  for (const [index, ring] of rings.entries()) {
    let area = 0;
    for (let i = 2; i < ring.length; i += 2) area += ring[i - 2] * ring[i + 1] - ring[i] * ring[i - 1];
    const sign = (area > 0) === (index !== 0) ? 1 : -1;
    for (let start = 0; start < ring.length - 2; start += 64) {
      const end = Math.min(start + 64, ring.length - 2);
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (let i = start; i <= end; i += 2) {
        west = Math.min(west, ring[i]); east = Math.max(east, ring[i]);
        south = Math.min(south, ring[i + 1]); north = Math.max(north, ring[i + 1]);
      }
      chunks.push({ ring, start, end, west, east, south, north, sign });
    }
  }
  return chunks;
}

export function foreshore(ground: Ground, high: boolean, reserved: (x: number, z: number) => boolean,
    { deck, pile, rock, wall, sheds, umbrellas, tenders, tree }: Furniture) {
  const { chart } = ground;
  const coast = runs(chart.data.rings);
  const reach = high ? 980 : 740;
  const near = high ? 515 : 365;

  return function* place(at: Point) {
    for (const { ring, start, end, west, east, south, north, sign } of coast) {
      if (at.x + reach < west || at.x - reach > east || at.z + reach < south || at.z - reach > north) continue;
      for (let i = start; i < end; i += 2) {
        const x0 = ring[i], z0 = ring[i + 1], dx = ring[i + 2] - x0, dz = ring[i + 3] - z0;
        const length = Math.sqrt(dx * dx + dz * dz);
        // The Heads are joined on paper only. The cliffs have their own mesh.
        if (length < .6 || length > 500) continue;
        const nx = -dz * sign / length, nz = dx * sign / length, angle = Math.atan2(-nx, nz);
        const count = Math.ceil(length / 10), step = length / count;
        for (let j = 0; j < count; j++) {
          const x = x0 + dx * (j + .5) / count, z = z0 + dz * (j + .5) / count;
          const d2 = (x - at.x) ** 2 + (z - at.z) ** 2, home = ground.river ? x * x + z * z : Infinity;
          if (d2 > reach * reach || onHeads(x, z) || shipyardRemains(x, z) || (reserved(x, z) && !builtSite(x, z)) ||
            (nearClub(x, z) && clubGround(x, z, 10)) || Math.abs(chart.distance(x, z)) > 2.5) continue;
          const v = hash(x, z), r = hash(z, x), close = d2 < near * near;
          const bx = x + 9 * nx, bz = z + 9 * nz;
          const kind = chart.landUse(bx, bz);
          const beach = kind === 4 || chart.landUse(x, z) === 4;
          const oldBank = home < 914 ** 2;
          const park = kind === 3, wild = kind === 2 || kind === 5 || kind === 7 || bushPoint(x, z);
          const built = !wild && (kind === 6 || kind === 9 || builtSite(x, z)) ||
            (x > 2700 && x < 5510 && z < -1880 && !park && !wild);
          const residential = !built && !park && !wild && !beach;
          const wallHere = built || (!wild && hash(Math.floor(x / 82), Math.floor(z / 82)) > (park ? .64 : .26));
          // The raster rounds the tips of some narrow spits. Test both
          // ends of the frontage before extending coping or rock there.
          const safe = !oldBank && !beach &&
            chart.distance(x + nz * step * .5, z - nx * step * .5) < .95 &&
            chart.distance(x - nz * step * .5, z + nx * step * .5) < .95;
          if (safe) {
            if (wallHere) {
              // Limestone coping above courses of tidal sandstone. Extend
              // the landward return far enough to meet the coarse terrain.
              const h = built ? 2.35 : 1.94;
              wall.put(x + nx * 1.46, h / 2 - .55, z + nz * 1.46, step + .22, h + 1.1, 2.93, angle,
                built ? 0x998b79 : 0xb6a17f, .84 + .26 * r);
              if (close) {
                deck.put(x + nx * .68, h, z + nz * .68, step + .18, .23, 1.68, angle, 0xc6bba7, .82 + .2 * r);
                if (built && step > 6 && v > .45) {
                  pile.put(x + nx * .33, h + .32, z + nz * .33, .53, .52, .53, angle, 0x302e29);
                  deck.put(x + nx * .33, h + .59, z + nz * .33, .81, .16, .36, angle, 0xe6a324);
                }
              }
            } else if (chart.distance(bx, bz) < -6) {
              // Broad beds above a dark, wave-cut foot. A second offset
              // layer breaks the outline on bushier points and escarpments.
              const wide = step * .54 + .38;
              rock.put(x + nx * 2.4, v * .46, z + nz * 2.4, wide, .7 + r, 2.19 + v * .48,
                angle + (v - .5) * .084, 0x9a805c, .76 + .4 * r);
              if (close && wild && r > .31 && kind !== 7) {
                rock.put(x + nx * 4.22, .94 + r, z + nz * 4.22, wide * 1.12, .86 + v, 2.91, angle, 0xb08763);
              }
            }
          }
          // Avoid the ends of tiny spits, sharp corners and the surveyed
          // yards. The front of a full-size shed is still inside the bank.
          if (step < 3 || chart.distance(bx, bz) > -6 || reserved(bx, bz)) continue;
          const y = ground.height(bx, bz);
          if (beach) {
            if (close && kind === 4 && y < 2 && step > 5 && v < .42) {
              const scale = .83 + r * .37, colour = CANVAS[Math.floor(r * CANVAS.length)];
              if (v < .13) tenders.put(bx, y - .14, bz, scale, 1, scale, angle + .54 * r, colour);
              else {
                umbrellas.put(bx, y - .05, bz, scale, scale, scale, angle + r - .5, colour);
                if (v > .32 && step > 8) {
                  const u = bx + 3.5 * nz, w = bz - 3.5 * nx;
                  umbrellas.put(u, ground.height(u, w) - .05, w, .92, .93, .92, angle - .3, 0x359fb1);
                }
              }
            }
            // Keep the sand clear, with a line of figs and pines behind it.
            const u = x + nx * 25, w = z + nz * 25;
            if (r > .51 && home > 820 ** 2 && chart.distance(u, w) < -12 && !reserved(u, w))
              tree(u, w, ground.height(u, w), 14 + v * 8, r, v < .28 ? 4 : 1);
            continue;
          }
          if (residential && step > 7 && v < .22 && y < 5.6 && home > 220 ** 2) {
            const scale = .76 + .25 * r, top = Math.max(1.9, ground.height(x + 4 * nx, z + 4 * nz));
            const sx = x + 5.5 * nx, sz = z + 5.5 * nz;
            if (chart.distance(sx, sz) < -4.8 && (!nearClub(sx, sz) || !clubGround(sx, sz, 15))) {
              sheds.put(sx, top, sz, scale, .86 + r * .19, scale, angle, SHEDS[Math.floor(r * SHEDS.length)]);
              continue;
            }
          }
          if (oldBank || built) continue;
          if (wild || (park && r > .68) || residential && r < .58) {
            const swamp = kind === 7;
            const h = swamp ? 3.8 : park ? 13.5 : 4.2 + 5 * v;
            tree(bx, bz, y - .45, h, r, swamp ? 5 : v < .4 ? 0 : 1);
            if (close && wild) {
              const u = x + nx * 4.3, w = z + nz * 4.3;
              tree(u, w, ground.height(u, w) - .25, 2.5 + 2 * r, v, 1);
            }
          }
        }
      }
      yield;
    }
  };
}
