import { radians } from "./math";

export interface Mooring {
  x: number;
  z: number;
  length: number;
  motor: boolean;
  hull: number;
  phase: number;
  /** True for a mapped buoy, false for a boat in a mapped mooring field. */
  mapped: boolean;
}

/** Sheer around a fixed buoy. Compute the identical waterline centre and
 * orientation for the helm, chart and both levels of render detail. */
export function swing(boat: Mooring, time: number, from: number) {
  const turn = 13 * Math.sin(time * .11 + boat.phase) + 4 * Math.sin(time * .31 + boat.phase * 2.3);
  const heading = radians(from + turn);
  const east = Math.sin(heading), north = Math.cos(heading);
  const scope = boat.length * .9;
  return { x: boat.x - east * scope, z: boat.z - north * scope, heading, east, north };
}
