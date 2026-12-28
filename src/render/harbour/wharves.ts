import { QUAY } from "../../harbour/berths";
import { MeshBuilder } from "../environment/build";
import { INK, RIVET, STEEL, WHITE, site } from "./site";

const TEAL = 0x30605c, GLASS = 0x28404a, PILES = 0x514237, ROOF = 0x849291;
const STEPS = 0xaaa191, CLADDING = 0xd5c8b7, RUST = 0x894f39;
type Site = ReturnType<typeof site>;

// Cast letters facing the water. Strokes are in a 4 by 6 unit sign grid.
const letters: Record<string, string> = {
  "2": "05163645440040", "3": "06464000 2343", "4": "060343 4640", "5": "46060333424000",
  "6": "460600404303", M: "0006234640", A: "002640 1232", N: "00064046", L: "060040",
  Y: "062346 2320", W: "0600234046", H: "0006 0343 4640", R: "00063645443303 2340",
  F: "000646 0333", C: "451605011041", I: "0646 2620 0040", U: "060110304146",
  Q: "163645413010010516 2240", T: "0646 2620", S: "46160504133342413000", O: "163645413010010516",
};

function sign({ at, bar }: Site, text: string, y: number, along: number, h: number, tone: number) {
  const u = h / 6;
  for (let j = 0; j < text.length; j++) {
    if (text[j] === " ") continue;
    const left = ((text.length - 1) * .5 - j) * 6.6 + 2;
    for (const line of letters[text[j]].split(" ")) {
      const point = (i: number) => at((left - Number(line[i])) * u, y + Number(line[i + 1]) * u, along);
      for (let i = 2; i < line.length; i += 2) bar(point(i - 2), point(i), .84 * u, tone);
    }
  }
}

export function circularQuay() {
  const b = new MeshBuilder();
  // Five fingers share the station concourse at the back. Use each
  // mapped pier head and turn the rows of piles with the berth.
  for (const [number, x, z, heading, length] of QUAY) {
    const wharf = site(x, z, heading, b);
    const { box, bar, at } = wharf;
    box(0, 1.74, -length / 2, 14, .66, length, STEPS, 0xcabeaa);
    box(0, 5.52, -length / 2 - 3, 13.7, .46, length - 8, STEEL, 0xb7bcb9);
    box(0, 5.94, -length / 2 - 4, 8.3, .4, length - 10, ROOF, 0xd1cfc6);
    box(0, 3.6, -length / 2 - 11, 5.3, 3.15, length - 27, GLASS);
    box(0, 4.81, -length / 2 - 10, 5.52, .41, length - 25, WHITE);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 10; j++) {
        const s = side * 6, d = -j * 7.9 - 2;
        box(s, 3.73, d - 5.8, .25, 3.3, .25, TEAL);
        box(side * 2.71, 3.61, d - 7, .19, 3.15, .48, WHITE);
        if (j < 7) {
          box(s, 1.4, d, .54, 5.8, .54, PILES);
          box(s, 4.47, d, .58, 2.21, .58, WHITE);
          if (j % 3 !== 2) bar(at(s, 3, d), at(s, 3, d - 7.9), .08, WHITE);
        }
      }
      box(side * 6.52, 5.31, -length / 2 - 3, .58, .27, length - 8, TEAL);
      box(side * 5.91, 4.95, -6.8, .52, .58, .48, 0xe97432);
    }
    box(0, 6.27, -6.7, 2.8, 2.49, .39, 0x184c43);
    sign(wharf, String(number), 5.48, -6.47, 1.56, WHITE);
  }
  const station = site(3794, -2681, 5.7, b);
  const { box } = station;
  box(0, 5, 0, 277, 10, 28, STEEL);
  box(0, 9.8, 0, 326, 1.45, 34, CLADDING, RIVET);
  box(0, 17.66, 0, 350, 1.3, 31, RIVET, STEEL);
  box(0, 18.8, 15.4, 350, 1.35, .5, CLADDING);
  box(0, 13.6, -6, 303, 5, 7, GLASS);
  for (let i = -26; i <= 26; i++) {
    box(i * 5.7, 13.75, 11, .44, 6.7, .54, CLADDING);
    if (!(i % 2)) box(i * 5.7, 5.4, 14.7, .81, 9, 1.15, CLADDING);
  }
  box(0, 14.5, 15, 77, 9.5, 4, 0xd8c3b2);
  box(0, 13.58, 17, 65, 2.22, .22, GLASS);
  for (let i = -16; i <= 16; i++) box(i * 2, 13.58, 17.16, .16, 2.2, .13, RIVET);
  sign(station, "CIRCULAR QUAY RAILWAY STATION", 16, 17.08, .99, INK);
  return b;
}

export function manlyWharf() {
  const wharf = site(10545, 4102, 200.45);
  const { at, b, bar, box } = wharf;
  box(0, 4.75, -6, 19.3, 5.2, 84, GLASS);
  box(0, 2.88, -5.7, 20, 1.2, 85, WHITE);
  box(0, 7.55, -5, 20, 1.22, 84, WHITE);
  box(0, 8.42, -6, 21.1, .57, 84, STEEL, ROOF);
  sign(wharf, "MANLY WHARF", 7.02, 37.21, 1.27, 0x18334d);
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 16; i++) {
      box(side * 9.78, 5, 36 - 5 * i, .43, 5, .41, WHITE);
      if (i > 13) continue;
      box(side * 13.4, 1.8, 42 - 5 * i, .68, 6, .68, PILES);
      box(side * 13.4, 5.33, 42 - 5 * i, .72, 2.9, .72, WHITE);
    }
    bar(at(side * 13.4, 3.2, 42), at(side * 13.4, 3.2, -34), .09, WHITE);
  }
  for (let i = -9; i <= 9; i++) box(i, 5.14, 36.16, .1, 3.65, .24, RUST);
  box(0, 10.26, -35, 17, 5.3, 22, CLADDING, WHITE);
  box(0, 11.22, -23.8, 15, 1.52, .49, GLASS);
  box(0, 13.04, -35, 18, .53, 23, RUST);
  for (let i = -2; i <= 2; i++) box(i * 2.4, 11, -23.5, .3, 2.9, .33, WHITE);
  // Low waterside dining pavilion, shade umbrellas and balustrade.
  const east = site(10622, 4089, 209.4, b);
  east.box(0, 4.75, -14, 19, 5.15, 28, GLASS);
  east.box(0, 7.52, -13, 21, .61, 30, WHITE);
  for (let i = 0; i < 5; i++) {
    east.box(i * 4 - 8, 4.78, .1, .37, 4.91, .45, RUST);
    for (const f of [7, 17]) {
      b.cylinder(east.at(i * 4 - 8, 2.16, f), .075, 2.65, PILES);
      b.cylinder(east.at(i * 4 - 8, 4.75, f), 2.2, .63, WHITE, 8, .16);
    }
  }
  return b;
}
