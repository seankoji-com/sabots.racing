// Which way the sailor should turn now, for every part of the screen that says so: the course label, the big message
// and the gold patch on the touch tiller. One answer, so they never pull against each other.
import { bearingTo, difference, type Point } from "../sim/math";
import { raceGuide, sailingHeading } from "../sim/pilot";
import type { RaceState } from "../sim/race";
import { NO_GO, wayOut } from "./manoeuvre";

/** Degrees off the course that need no turn. */
const ON_COURSE = 5;

export interface CourseCue {
  point: Point;
  /** Bearing of that point. */
  target: number;
  /** Degrees to turn, negative to port. */
  delta: number;
  /** −1 port, 1 starboard, 0 on course. */
  turn: -1 | 0 | 1;
  /** The turn goes through the wind, and has to be held until the sail fills on the other side. */
  tack: boolean;
  /** She is pointing too close to the wind to sail. */
  stalled: boolean;
  /** The point lies too close to the wind to sail straight at. */
  upwind: boolean;
}

export function courseCue(state: RaceState): CourseCue {
  const { boat } = state;
  const point = raceGuide(state).target;
  const target = bearingTo(boat.x, boat.z, point);
  // A club race leaves the tacks to the sailor.
  const aim = state.startMode === "club" || boat.phase === 0 ? target : sailingHeading(boat, point);
  const off = difference(boat.heading, boat.from), aimOff = difference(aim, boat.from);
  // Only when the course itself can be sailed: a mark dead upwind is no reason to turn for it.
  const through = Math.abs(aimOff) >= NO_GO && off * aimOff < 0 && Math.abs(aimOff - off) < 180;
  // Once a tack is wanted, being let go half way does not call it off.
  const out = wayOut(boat, through ? Math.sign(aimOff) : 0);
  const goal = out ?? aim;
  const delta = difference(goal, boat.heading);
  const turn = Math.abs(delta) <= ON_COURSE ? 0 : delta < 0 ? -1 : 1;
  return { point, target, delta, turn, tack: through && turn !== 0, stalled: out !== null, upwind: aim !== target };
}
