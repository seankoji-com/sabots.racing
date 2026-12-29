// Centres, spans and bearings follow the mapped bridge alignments. Keep
// the road, its reflection, the chart and the foundations in one frame.
import { radians } from "../sim/math";
import type { Footprint } from "./chart";

type Construction = "through" | "viaduct" | "rail" | "stay" | "bascule" | "swing" | "arch" | "steel";
function crossing(name: string, x: number, z: number, heading: number, length: number, width: number,
    height: number, form: Construction, piers: number[]) {
  const s = Math.sin(radians(heading)), c = Math.cos(radians(heading));
  return { name, x, z, heading, length, width, height, form, piers, s, c };
}

export const HARBOUR = crossing("Harbour Bridge", 3753, -1676, 25, 1149, 49, 55, "steel", [-277, 277]);
export const GLADESVILLE = crossing("Gladesville Bridge", -2032, -543, 141.6, 583, 25, 45, "arch", [-154, 154]);
export const SPIT = crossing("Spit Bridge", 7055, 3860, 5.8, 227, 18, 8.7, "bascule", [-80, -47, -15, 15, 47, 80]);

export const CROSSINGS = [
  HARBOUR, GLADESVILLE, SPIT,
  crossing("Anzac Bridge", 1461, -3544, 108.8, 805, 32, 30, "stay", [-316, -172.5, 172.5, 316]),
  crossing("Pyrmont Bridge", 2827, -3708, 101.6, 342, 18, 9, "swing", [-134, -105, -76, 0, 76, 105, 134]),
  crossing("Iron Cove Bridge", -708, -2435, 137.8, 500, 37, 17, "through", [-193, -138, -83, -28, 28, 83, 138, 193]),
  crossing("Fig Tree Bridge", -2195, 837, 2.2, 217, 21, 18, "viaduct", [-76, -27, 27, 76]),
  crossing("Tarban Creek Bridge", -2297, -13, 176.3, 241, 22, 27, "viaduct", [-94, -45, 45, 94]),
  crossing("Roseville Bridge", 3097, 7137, 50, 350, 32, 22, "viaduct", [-90, -22, 48, 118]),
  crossing("Ryde Bridge", -6926, 1527, 51.4, 342, 33, 14, "through", [-145, -93, -41, 10, 70, 124]),
  crossing("John Whitton Bridge", -7501, 1712, 9.8, 305, 18, 13, "rail", [-125, -75, -24, 25, 84, 132]),
  crossing("Silverwater Bridge", -10966, 1458, 6.2, 202, 23, 13, "viaduct", [-76, -27, 40, 88]),
  crossing("Bennelong Bridge", -8142, 1097, 119.6, 333, 21, 10, "viaduct", [-125, -75, -25, 25, 75, 125]),
  crossing("Gasworks Bridge", -14561, 2464, 21.7, 110, 11, 9, "through", [-39, -13, 17, 43]),
  crossing("James Ruse Drive", -13629, 2566, 5.8, 138, 29, 11, "viaduct", [-49, 0, 49]),
  crossing("Camellia light rail", -13314, 2509, 25.6, 133, 9, 10, "rail", [-42, 0, 42]),
  crossing("Epping Road", -2401, 4054, 128, 91, 42, 14, "viaduct", [-21, 21]),
  crossing("Fullers Bridge", -1185, 4960, 75.7, 66, 10, 10, "viaduct", [-16, 16]),
];
export type Crossing = typeof HARBOUR;

// Only the pads are solid. Leave the water under a span open, including
// the channel through the Spit's opening leaf.
export function footing(span: Crossing, along: number): Footprint {
  const [width, length] = span === HARBOUR ? [55, 40] : span === GLADESVILLE ? [23, 7] :
    span === SPIT && Math.abs(along) === 15 ? [29, 5.6] : span.form === "swing" && !along ? [14, 14] :
    [span.width * .92, span.form === "stay" ? 7 : 3.4];
  return [span.x + span.s * along, span.z + span.c * along, width * 10, length * 10, -radians(span.heading) * 1000];
}

// Harbour lights on piles. The two channel marks have open legs under
// the platform, with a red or green roof and gallery.
export const LIGHTS = [
  { name: "Western Channel", x: 8728, z: -359, height: 8, colour: 0x41866c },
  { name: "Eastern Channel", x: 9424, z: -506, height: 8, colour: 0xc84836 },
  { name: "Shark Island", x: 8074, z: -2149, height: 10, colour: 0xc84836 },
  { name: "Bradleys Head", x: 7103, z: -1823, height: 7, colour: 0x3c7258 },
  { name: "Robertsons Point", x: 5835, z: -1281, height: 8, colour: 0x42645f },
];
