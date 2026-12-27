// The sailor's navigator: where to steer next and which way to turn for it, for every part of the screen that says so.
//
// It remembers what it asked for. A guide worked out afresh each instant changes its mind half way through a turn, when
// a mark comes a degree nearer the wind or lies dead astern, and a learner who does as it says stalls or sails straight
// off. So it picks a tack and keeps to it until the turn is done, and picks a way round and keeps to that. It only
// watches: nothing here moves a boat, and the fleet's pilots (pilot.ts) never ask it.
import { courseMark, headingTo, markPoint, nearMark, type Boat } from "./boat";
import { bearingTo, degrees, difference, distance, unit, type Point } from "./math";
import { raceGuide, seenFromMark } from "./pilot";
import type { RaceState } from "./race";
import { velocity } from "./rules";
import { crossingRisk } from "./wash";

/** Degrees off the wind inside which the sail gives no drive. */
const NO_GO = 43;
/** The closest course asked for, and how close a mark she is already heading for may come before it is given up. */
const CLOSE = 54, GIVEN_UP = 46;
/** Degrees off the wind at which a mark is worth tacking for, so a little slip on the way still leaves it laid. */
const LAID = 60;
/** Metres from a mark she cannot lay at which to tack for it: early enough for two calm tacks in open water. */
const TACK_FROM = 24, TOO_LATE = 9;
/** Degrees off the course that need no turn, and those she still swings at full rudder after she is told. */
const ON_COURSE = 5, SWING_ON = 14;
/** Degrees off the course that make a turn worth keeping to one way round. */
const BIG_TURN = 25;

export interface Nav {
  /** What she was sailing for when this began: a new leg starts afresh. */
  leg: number;
  /** The tack asked for: 1 with the wind on her port side, −1 starboard. */
  side: -1 | 1;
  /** She has been on that tack since it was asked for. */
  settled: boolean;
  /** The way round of the turn she is being asked to make, 0 for none. */
  turning: -1 | 0 | 1;
  /** The spot behind her mark she is being taken back to, to round it again. */
  back?: Spot;
  /** When she last went wrong at it. */
  again?: number;
}

export interface CourseCue {
  point: Point;
  /** Bearing of that point. */
  target: number;
  /** Degrees to turn, negative to port. More than 180 when she is to go the long way round. */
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

type Spot = { ahead: number; abeam: number };
/** Metres off the buoy she goes round it. */
const ROOM = 3.4;
/**
 * Where to steer to go round her mark with it on her right: along the edge of a circle round it. The same rule brings
 * her in, past and round, from wherever she is, so the way never jumps from one spot to the next beside the buoy.
 */
function passing(boat: Boat): Point {
  const mark = markPoint(courseMark(boat));
  const metres = distance(boat.x, boat.z, mark), to = bearingTo(boat.x, boat.z, mark);
  // Too close already: along the circle, and out from the buoy.
  const wide = metres > ROOM ? degrees(Math.asin(ROOM / metres)) : 90 + 25 * (ROOM - metres);
  const way = unit(to - Math.min(130, wide)), run = Math.max(5, Math.sqrt(Math.max(0, metres ** 2 - ROOM ** 2)));
  return { x: boat.x + way.x * run, z: boat.z + way.z * run };
}

/** How close to her mark, metres, the straight line between two spots runs, and where. */
function closest(from: Spot, to: Spot): Spot & { gap: number } {
  const x = to.ahead - from.ahead, y = to.abeam - from.abeam;
  const t = Math.min(1, Math.max(0, -(from.ahead * x + from.abeam * y) / Math.max(1e-6, x * x + y * y)));
  const near = { ahead: from.ahead + t * x, abeam: from.abeam + t * y };
  return { ...near, gap: Math.hypot(near.ahead, near.abeam) };
}

/** She passed her mark on the wrong side, or touched it, and has to round it again. */
export const goingBack = (boat: Boat) => boat.markMissedTime !== undefined || boat.markHitTime !== undefined;

/**
 * The spot behind her mark from which a boat that has to round it again sails in: the one she can reach and turn at
 * soonest. From each the last leg past the mark is laid with something in hand.
 */
function spotBehind(boat: Boat): Spot {
  const approach = headingTo(courseMark(boat));
  const here = seenFromMark(boat, boat);
  let best: Spot = { ahead: -11, abeam: -3 }, least = Infinity;
  for (let swing = -90; swing <= 90; swing += 15) {
    const last = approach + swing;
    if (Math.abs(difference(last, boat.from)) < LAID + 3) continue;
    const run = unit(swing);
    const spot = { ahead: -1 - 10 * run.z, abeam: -3 - 10 * run.x };
    if (spot.ahead > -5) continue;
    const metres = Math.hypot(spot.ahead - here.ahead, spot.abeam - here.abeam);
    const way = approach + Math.atan2(spot.abeam - here.abeam, spot.ahead - here.ahead) * 180 / Math.PI;
    const wind = difference(way, boat.from), upwind = Math.abs(wind) < CLOSE;
    // Beaten to, it is further, and takes a tack more.
    const sailed = upwind ? metres * Math.cos(wind * Math.PI / 180) / Math.cos(CLOSE * Math.PI / 180) + 10 : metres;
    const arrives = upwind ? boat.from + sign(wind) * CLOSE : way;
    const round = difference(last, arrives);
    const tacks = difference(arrives, boat.from) * difference(last, boat.from) < 0 && Math.abs(difference(arrives, boat.from) + round) < 180;
    const cost = sailed + Math.abs(round) / 18 + (tacks ? 6 : 0) + (closest(here, spot).gap < CLEAR ? 5 : 0);
    if (cost < least) { least = cost; best = spot; }
  }
  return best;
}
/** Metres she slips downwind while she turns to sail in. */
const SLIP = 4;
/** Metres to keep off the buoy on the way back. */
const CLEAR = 3;

/** Counts the times she has gone wrong at a mark, so that each starts a new way back. */
const again = (boat: Boat) => Math.max(boat.markMissedTime ?? 0, boat.markHitTime ?? 0);

/** The spot she is being taken back to, until she is there or can already lay the mark from where she is. */
function wayBack(boat: Boat, last: Nav | undefined): Spot | undefined {
  if (!goingBack(boat)) return undefined;
  const fresh = last?.again !== again(boat);
  if (!fresh && !last?.back) return undefined;
  const back = fresh ? spotBehind(boat) : last!.back!;
  const { ahead, abeam } = seenFromMark(boat, boat);
  // From where the turn in will leave her, that is: she slips downwind through it.
  const slip = unit(boat.from + 180);
  const after = { ...boat, x: boat.x + SLIP * slip.x, z: boat.z + SLIP * slip.z };
  const lays = Math.abs(difference(bearingTo(after.x, after.z, passing(after)), boat.from)) >= LAID;
  return ahead < -5 && lays || ahead < -14 || Math.hypot(ahead - back.ahead, abeam - back.abeam) < 2 ? undefined : back;
}

/** Metres from the boat at which a sign on the water would only cover her own sail. */
const AT_HAND = 7;

/** Where the sailor is heading now. `line` is said on the water there. */
export function sailorGuide(state: RaceState, nav = state.nav): { target: Point; line: string } {
  const { boat } = state;
  if (boat.phase !== 1) return raceGuide(state);
  const mark = courseMark(boat), here = seenFromMark(boat, boat);
  // No sign asks her on while a powerboat is about to run her down, or while she has a penalty to turn.
  const danger = !!state.sailors[0].penalty || !!state.wrecks && !!state.pass && !state.pass.seen && crossingRisk(state.pass, boat, velocity(boat));
  if (nav?.back) {
    // Straight there, or by way of a point wide of the buoy.
    const near = closest(here, nav.back);
    const wide = near.gap < CLEAR && near.gap > 0.05 ? (CLEAR + 2) / near.gap : 0;
    const past = Math.hypot(near.ahead - here.ahead, near.abeam - here.abeam) < 1;
    const via = near.gap < CLEAR && !past;
    const target = !via ? nearMark(mark, nav.back.ahead, nav.back.abeam)
      : wide ? nearMark(mark, near.ahead * wide, near.abeam * wide) : nearMark(mark, 0, CLEAR + 2);
    return { target, line: !danger && distance(boat.x, boat.z, target) > AT_HAND ? "This way" : "" };
  }
  const target = passing(boat), metres = distance(boat.x, boat.z, target);
  return { target, line: !danger && here.ahead < 0 && metres > AT_HAND && metres < 30 ? "Pass here" : "" };
}

const sign = (value: number) => value < 0 ? -1 : 1;

/** What to ask of the sailor now, given what was last asked, and what to remember of it. */
export function navigate(state: RaceState, last: Nav | undefined): { nav: Nav; cue: CourseCue } {
  const { boat } = state;
  const leg = boat.phase * 100 + boat.leg;
  const old = last?.leg === leg ? last : undefined;
  const back = boat.phase === 1 ? wayBack(boat, old) : undefined;
  const point = sailorGuide(state, { back } as Nav).target;
  const target = bearingTo(boat.x, boat.z, point);
  const off = difference(boat.heading, boat.from), direct = difference(target, boat.from);
  let { side, settled, turning } = old ?? { side: sign(off) as -1 | 1, settled: true, turning: 0 as Nav["turning"] };
  let aim = target;
  if (Math.abs(difference(target, boat.heading)) <= ON_COURSE && Math.abs(off) >= NO_GO) {
    // Already sailing straight at it, however close to the wind: nothing to turn for.
    side = sign(off) as -1 | 1;
    settled = true;
    turning = 0;
  // Before the start she only has the line to reach, and a club race leaves the tacks to the sailor.
  } else if (boat.phase !== 0 && state.startMode !== "club") {
    // She was on the tack asked for and is going about of her own accord: on a beat either will do, so go with her.
    const about = off * side <= -NO_GO || off * side < 30 && boat.steer * side < -0.5;
    if (settled && about && Math.abs(direct) < LAID) side = -side as -1 | 1, settled = false;
    // Never half way through a turn already asked for.
    else if (direct * side <= -LAID && (settled || Math.abs(off) >= NO_GO)) side = -side as -1 | 1, settled = false;
    else if (settled && direct * side >= 0 && direct * side < GIVEN_UP) {
      const metres = Math.hypot(point.x - boat.x, point.z - boat.z);
      if (metres < TACK_FROM && metres > TOO_LATE) side = -side as -1 | 1, settled = false;
    }
    if (off * side >= NO_GO) settled = true;
    aim = boat.from + side * Math.max(CLOSE, direct * side);
  } else if (Math.abs(off) < NO_GO) {
    // Head to wind the way out comes first: the way she is already turning, else the short one.
    aim = boat.from + (Math.abs(boat.steer) > 0.15 ? sign(boat.steer) : sign(off)) * CLOSE;
  }

  let delta = difference(aim, boat.heading);
  if (Math.abs(delta) < BIG_TURN) turning = 0;
  else {
    // Dead astern, either way will do and the shorter one changes with every wobble. Right is the way round a buoy.
    if (!turning) turning = Math.abs(delta) > 165 ? Math.abs(boat.steer) > 0.15 ? sign(boat.steer) : 1 : sign(delta);
    if (delta * turning < 0) {
      const round = 360 - Math.abs(delta);
      // She has come so far the other way that the turn asked for no longer makes sense.
      if (round > 230) turning = sign(delta);
      else delta = round * turning;
    }
  }
  const near = ON_COURSE + (boat.steer * delta > 0 ? SWING_ON * Math.abs(boat.steer) : 0);
  const turn = Math.abs(delta) <= near ? 0 : sign(delta);
  // The wind is within the turn, still to come.
  const aimOff = difference(aim, boat.from);
  const tack = turn !== 0 && off * aimOff < 0 && turn === sign(aimOff) && Math.abs(aimOff) >= NO_GO;
  return {
    nav: { leg, side, settled, turning, back, again: goingBack(boat) ? again(boat) : undefined },
    cue: { point, target, delta, turn, tack, stalled: Math.abs(off) < NO_GO, upwind: Math.abs(difference(aim, target)) > 0.5 },
  };
}

/** The cue for the race as it stands. */
export const courseCue = (state: RaceState) => navigate(state, state.nav).cue;
