// Reads each club's surroundings off the harbour chart. Only the tool that writes clubs.json and its test use this
// (tools/environment/clubs.mjs, tests/clubs.test.ts): the game takes the answers from the file.
import { Berths } from "./berths";
import { CLUB, type HarbourChart } from "./chart";
import { besideShed, CLUBS, HOME, onHarbour, OPEN_GRID } from "./clubs";

/** Metres a cell's middle has to be from the shore and any wharf: more than the cell's own half-width and a boat's. */
const CLEAR = 12;
/** Room a boat has round it when it is put afloat, metres. */
const LAUNCH_ROOM = 30;

export function surveyClubs(chart: HarbourChart) {
  const berths = new Berths(chart, 30);
  const room = (x: number, z: number) => Math.min(chart.distance(x, z), berths.pierClearance(x, z));
  return Object.fromEntries(CLUBS.map(club => {
    // Lane Cove has its own surveyed banks and clubhouse.
    if (club === HOME) return [club.id, { apron: 0, launch: CLUB, open: "" }];
    const beside = (out: number) => besideShed(club, out, club.side);
    const afloat = (out: number) => { const { x, z } = beside(out); return room(x, z); };
    let apron = Math.ceil(club.shed.depth / 2 + 6);
    while (chart.distance(beside(apron).x, beside(apron).z) <= 0) {
      if (++apron > 105) throw Error(club.name + " has no water in front of it");
    }
    let out = apron + 45;
    while (afloat(out) < LAUNCH_ROOM) {
      if (++out > apron + 120) throw Error(club.name + " has nowhere to launch");
    }
    const launch = beside(out);
    const { west, south, cell, columns, rows } = OPEN_GRID;
    const bytes = new Uint8Array(columns * rows / 8);
    for (let k = 0; k < columns * rows; k++) {
      const at = onHarbour(club, { x: west + (k % columns + .5) * cell, z: south + (Math.floor(k / columns) + .5) * cell });
      if (room(at.x, at.z) >= CLEAR) bytes[k >> 3] |= 1 << (k & 7);
    }
    return [club.id, { apron, launch: { x: Math.round(launch.x), z: Math.round(launch.z) }, open: btoa(String.fromCharCode(...bytes)) }];
  }));
}
