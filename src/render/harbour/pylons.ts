import { type site, GRANITE, INK, RIVET, STEEL, STONE } from "./site";

// The foundations touch the water inside the chart's original 55 × 40 m
// rectangles. Only the steel shoes cantilever out over the channel.
export function pylons({ at, b, box, bar }: ReturnType<typeof site>, side: number) {
  const end = side * 277;
  b.tint = 1;
  box(0, 5, end, 55, 16, 40, STONE, GRANITE);
  box(0, 12.7, end, 55.8, 1.1, 40.8, 0x867968, 0xc6b9a6);
  box(0, 51, end, 34, 5, 22, STONE);
  b.tint = 0;

  for (const sx of [-1, 1]) {
    const px = sx * 20.15;
    // A battered shaft, widening at the cornice and the roadway. Keep
    // the long, tapering arrises continuous between the stone courses.
    const along = (u: number, y: number, v: number) =>
      at(px + u * (7.4 - (y - 13) * .022), y, end + v * (13 - (y - 13) * .042));
    b.tint = 1;
    for (const dir of [-1, 1]) {
      b.quad(along(dir, 12, -1), along(dir, 86, -1), along(dir, 86, 1), along(dir, 12, 1), 0xb7ae9e);
      b.quad(along(-1, 12, dir), along(-1, 86, dir), along(1, 86, dir), along(1, 12, dir), 0xaea397);
    }
    box(px, 16, end, 15.2, 2.2, 27.5, 0x938978, GRANITE);
    box(px, 52.6, end, 14.7, 1.7, 24.5, STONE, GRANITE);
    box(px, 85.9, end, 13.5, 1.5, 21.7, 0x877a6b, GRANITE);
    box(px, 87.5, end, 12.8, 1.8, 21, GRANITE);
    b.tint = 0;
    box(px, 88.9, end, 10.1, 1, 16.6, RIVET, 0x7a807c);

    // Observation gallery. Set the reveals on the slope of the face so
    // that their sills still protrude in a view from directly underneath.
    const panel = (x: number, y: number, z: number, width: number, height: number, tone: number) => {
      const edge = (u: number, h: number) => {
        return at(px + sx * (7.4 - (h - 13) * .022 + x), h, end + z + u);
      };
      b.quad(edge(-width, y), edge(width, y), edge(width, y + height), edge(-width, y + height), tone);
    };
    for (let j = -2; j <= 2; j++) {
      panel(.08, 71.5, j * 3.3, 1.12, 10, 0x8a7967);
      panel(.16, 72, j * 3.3, .82, 9.5, INK);
      panel(.23, 78.4, j * 3.3, .84, .35, GRANITE);
      panel(.26, 72, j * 3.3, .12, 9.5, RIVET);
    }
    box(px + sx * 6.24, 71.3, end, .74, .75, 17.2, STONE, GRANITE);
    for (const dir of [-1, 1]) {
      for (const u of [-.47, 0, .47]) {
        const p = (i: number, y: number) => along(u + i, y, dir * 1.011);
        b.quad(p(-.115, 62), p(.115, 62), p(.115, 81), p(-.115, 81), 0x5f584e);
        b.quad(p(-.115, 70), p(.115, 70), p(.115, 70.7), p(-.115, 70.7), GRANITE);
      }
      box(px + sx * 6.2, 76.1, end + dir * 9.4, 1.35, 16, 1.4, GRANITE);
      box(px + sx * 7.1, 35.3, end + dir * 10, 1.52, 36, 2.1, 0xa39887);
    }
    // Cobbled access arch in the base, with voussoirs and a keystone.
    const portal = (u: number, y: number) => at(sx * 27.58, y, end + u);
    const brick = (index: number, radius: number) => {
      const a = Math.PI * index / 10;
      return portal(Math.cos(a) * radius, 6.9 + Math.sin(a) * radius);
    };
    b.quad(portal(-3, 2.2), portal(3, 2.2), portal(3, 6.9), portal(-3, 6.9), INK);
    for (let i = 0; i < 10; i++) {
      b.tri(portal(0, 6.9), brick(i, 3), brick(i + 1, 3), INK);
      b.quad(brick(i, 3), brick(i, 4), brick(i + 1, 4), brick(i + 1, 3), i % 2 ? 0xbbae9b : 0xd4c4a9);
    }
    box(sx * 27.53, 10.4, end, .46, 1.6, .97, 0xdfceae);
    box(sx * 27.53, 2.05, end, .48, .36, 36, 0x776e62);
    for (const dir of [-1, 1]) {
      box(sx * 27.52, 4.55, end + dir * 3.52, .27, 4.7, 1, GRANITE);
      box(sx * 27.53, 7, end + dir * 11.8, .23, 4.6, 2.4, INK);
    }
    // The arch feet and their pins meet the under-slung bearing plates.
    const shoe = sx * 15;
    bar(at(shoe, 7.2, side * 251.5), at(shoe, 7.2, side * 258.5), 6.3, STEEL, 1.5);
    bar(at(shoe, 6.4, side * 251.5), at(shoe, 3.6, side * 258), 4.9, RIVET, 1.6);
    box(shoe, 8.8, side * 251.5, 4.9, 2.1, 3.3, RIVET, STEEL);
  }
}
