// The places on Sydney Harbour a sailor can call home: where the boatshed stands, where its start line is laid and how
// long its course is. Metres east and north of the Lane Cove start, as in chart.ts. See docs/clubs.md.
import { unit, type Point } from "../sim/math";
import surveyed from "./clubs.json" with { type: "json" };

interface Site {
  id: string;
  /** The place, which is also what is painted on the shed. */
  name: string;
  water: string;
  story: string;
  /** Middle of the shed. Its width runs along the wall that faces the water, on the compass `bearing`. */
  shed: Point & { width: number; depth: number; bearing: number };
  /** How far the ramp lies to one side of the shed, metres. */
  side?: number;
  /** Where the race course's own metres are measured from. */
  start: Point;
  /** Length of the legs, against Lane Cove's: shorter in a narrow reach, longer on open water. */
  scale: number;
  /** The colour of the club's flag and its dot on the chart. */
  colour: string;
}

const SITES = [
  {
    id: "lane-cove", name: "Lane Cove", water: "Lane Cove River",
    story: "Where every sailor starts: a quiet bend in the river, with bush on both banks and a steady breeze.",
    shed: { x: -80, z: 145, width: 15.7, depth: 17.9, bearing: 190 },
    start: { x: 0, z: 0 }, scale: 1, colour: "#ffca4d",
  },
  {
    id: "greenwich", name: "Greenwich", water: "Lane Cove River",
    story: "A gabled shed on a wharf near the mouth of the river. The reach is narrow, so the legs are short.",
    shed: { x: 1150, z: 367, width: 22, depth: 12.5, bearing: 248 },
    start: { x: 931, z: 358 }, scale: .87, colour: "#ffe45c",
  },
  {
    id: "drummoyne", name: "Drummoyne", water: "Parramatta River",
    story: "Curved roofs across the water from Snapper Island. Cockatoo Island lies just downriver.",
    shed: { x: -669, z: -1860, width: 38.5, depth: 35.8, bearing: 45 },
    start: { x: -459, z: -1725 }, scale: .96, colour: "#ff8375",
  },
  {
    id: "abbotsford", name: "Abbotsford", water: "Parramatta River",
    story: "On the point past Gladesville Bridge, where the river opens out into wide bays.",
    shed: { x: -3792, z: -743, width: 19.1, depth: 17.7, bearing: 356 }, side: -13,
    start: { x: -3860, z: -586 }, scale: .85, colour: "#8adaff",
  },
  {
    id: "watsons-bay", name: "Watsons Bay", water: "Lower harbour",
    story: "Black weatherboards and a red roof, just inside South Head. The longest legs on the harbour.",
    shed: { x: 10141, z: -1058, width: 16.3, depth: 14.9, bearing: 319 },
    start: { x: 9900, z: -914 }, scale: 1.24, colour: "#ff9685",
  },
  {
    id: "rose-bay", name: "Rose Bay", water: "Lower harbour",
    story: "A big open bay with a long rigging yard, and the city skyline to the west.",
    shed: { x: 8809, z: -3717, width: 38.1, depth: 14.8, bearing: 321 }, side: -30,
    start: { x: 8700, z: -3465 }, scale: 1.12, colour: "#82eacc",
  },
  {
    id: "northbridge", name: "Northbridge", water: "Middle Harbour",
    story: "A small green shed under steep bush, far up Middle Harbour past The Spit.",
    shed: { x: 5576, z: 3549, width: 11.7, depth: 7.4, bearing: 11 },
    start: { x: 5674, z: 3704 }, scale: .83, colour: "#afecbe",
  },
  {
    id: "putney", name: "Putney", water: "Parramatta River",
    story: "The furthest upriver, beside the park at Kissing Point Bay.",
    shed: { x: -6401, z: 1061, width: 20.7, depth: 26.9, bearing: 248 },
    start: { x: -6625, z: 1050 }, scale: .86, colour: "#ffcd9d",
  },
  {
    id: "hunters-hill", name: "Hunters Hill", water: "Parramatta River",
    story: "Rig on the grass at Clarkes Point and race with Cockatoo Island close by.",
    shed: { x: 145, z: -563, width: 21.2, depth: 26.3, bearing: 160 },
    start: { x: 223, z: -761 }, scale: .89, colour: "#95e4ff",
  },
  {
    id: "manns-point", name: "Manns Point", water: "Upper harbour",
    story: "Where the two rivers meet. A shed below the point, in sight of the city.",
    shed: { x: 1388, z: -582, width: 23.5, depth: 11, bearing: 205 },
    start: { x: 1320, z: -795 }, scale: .91, colour: "#b6e289",
  },
  {
    id: "rodd-point", name: "Rodd Point", water: "Iron Cove",
    story: "Sheltered water round Rodd Island, well away from the ferries.",
    shed: { x: -1974, z: -3127, width: 21.4, depth: 14, bearing: 344 }, side: -12,
    start: { x: -1880, z: -2930 }, scale: .84, colour: "#fbb1df",
  },
  {
    id: "snails-bay", name: "Snails Bay", water: "Upper harbour",
    story: "A little timber boatshed at Birchgrove, on a bay not much wider than the course.",
    shed: { x: 1240, z: -1204, width: 9, depth: 14, bearing: 160 },
    start: { x: 1495, z: -1310 }, scale: .82, colour: "#ffa967",
  },
] as const satisfies readonly Site[];

export type ClubId = typeof SITES[number]["id"];
/** What the chart says about a place, worked out by tools/environment/clubs.mjs so a race need not load the chart. */
interface Surveyed {
  /** The rigging deck, metres from the middle of the shed out to the water's edge. */
  apron: number;
  /** Afloat off the ramp, where Free sail begins. */
  launch: Point;
  /** Which cells round the race course are clear of the shore and the wharves (openWater). */
  open: string;
}
export interface Club extends Site, Surveyed { id: ClubId }
export const CLUBS: readonly Club[] = SITES.map(site => ({ ...site, ...(surveyed as Record<ClubId, Surveyed>)[site.id] }));
export const HOME: Club = CLUBS[0];
export const clubById = (id?: string | null): Club => CLUBS.find(club => club.id === id) ?? HOME;
/** Where something is saved for a club. Lane Cove keeps the names used before there was a choice. */
export const clubKey = (key: string, id: ClubId = HOME.id) => id === HOME.id ? key : `${key}:${id}`;
/** A place on a club's race course, in harbour metres, and the other way about. */
export const onHarbour = ({ start }: Club, { x, z }: Point): Point => ({ x: start.x + x, z: start.z + z });
export const onCourse = ({ start }: Club, { x, z }: Point): Point => ({ x: x - start.x, z: z - start.z });

/** A place by the shed: `out` toward the water from the middle of it, `across` along its wall. */
export function besideShed({ shed }: Pick<Club, "shed">, out: number, across = 0): Point {
  const d = unit(shed.bearing);
  return { x: shed.x + d.x * out - d.z * across, z: shed.z + d.z * out + d.x * across };
}

/** Metres from a place to the nearest shed or its rigging deck: 0 on it, and Infinity a long way off. */
export function fromShed(x: number, z: number) {
  let nearest = Infinity;
  for (const { id, shed, apron, side = 0 } of CLUBS) {
    if (id === HOME.id || Math.abs(x - shed.x) > 200 || Math.abs(z - shed.z) > 200) continue;
    const d = unit(shed.bearing), dx = x - shed.x, dz = z - shed.z;
    const out = dx * d.x + dz * d.z, across = dz * d.x - dx * d.z;
    const past = Math.max(-shed.depth / 2 - out, out - apron, 0);
    const beside = Math.max(Math.min(-shed.width / 2, side - 5) - across, across - Math.max(shed.width / 2, side + 5), 0);
    nearest = Math.min(nearest, Math.hypot(past, beside));
  }
  return nearest;
}
/** Whether a place is on the ground kept level and clear for a shed and its rigging deck. */
export const clubGround = (x: number, z: number, margin = 10) => fromShed(x, z) < margin;

/** The cells of `open`: 8 m square, row by row from the south-west, over the water a race can reach from the start. */
export const OPEN_GRID = { west: -400, south: -240, cell: 8, columns: 80, rows: 60 };
const grids = new Map<ClubId, string>();

/**
 * Whether a boat has open water round it at a place on a club's race course. It answers at once and always the same
 * way, as a race has to sail the same in a replay. Lane Cove's courses were laid clear of its banks, so there it is
 * always true.
 */
export function openWater(id: ClubId, x: number, z: number) {
  if (id === HOME.id) return true;
  const { west, south, cell, columns, rows } = OPEN_GRID;
  const i = Math.floor((x - west) / cell), j = Math.floor((z - south) / cell);
  if (!(i >= 0 && j >= 0 && i < columns && j < rows)) return false;
  let bytes = grids.get(id);
  if (bytes === undefined) grids.set(id, bytes = atob(clubById(id).open));
  const k = j * columns + i;
  return (bytes.charCodeAt(k >> 3) >> (k & 7) & 1) === 1;
}
