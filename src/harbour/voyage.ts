import { movedCourse, sailable, settle, type Boat } from "../sim/boat";
import { bearingTo, clamp, difference, distance, unit, wrap, type Point } from "../sim/math";
import type { RaceState } from "../sim/race";
import { gustField } from "../sim/gusts";
import type { HarbourChart } from "./chart";
import { HOME, onHarbour } from "./clubs";
import { harbourFleet, moveFerries, type Vessel } from "./ferries";
import { Sea } from "./weather";
import { Berths } from "./berths";

const MIN_WATER = 2.6;
const HULL_ROOM = 1.35;
const HEADS_LIMIT = 2;
const TRACK_STEP = 14;
/** Metres a tick. A little faster than the stern of the longest yacht swings. */
const FEND_STEP = .02;

export class Voyage {
  readonly sea: Sea;
  // Keep the static grids and spatial index out of race-state snapshots.
  readonly #chart: HarbourChart;
  readonly #berths: Berths;
  get chart() { return this.#chart; }
  get berths() { return this.#berths; }
  readonly vessels: Vessel[];
  readonly track: Point[];
  metres = 0;
  private warned = false;
  private lastTouch = -Infinity;
  private trackStep = TRACK_STEP;

  constructor(chart: HarbourChart, from: number, knots: number, readonly club = HOME, launch = club.launch) {
    this.#chart = chart;
    this.track = [{ ...launch }];
    this.sea = new Sea(chart, launch, from, knots);
    this.#berths = new Berths(chart, this.sea.from);
    this.vessels = harbourFleet(chart, this.berths);
    for (const vessel of this.vessels) vessel.move(0);
  }

  beforeStep(state: RaceState, time: number, dt: number) {
    this.sea.update(this.chart, state.boat, time, dt);
    state.wind.from = this.sea.from;
    this.berths.time = time;
    this.berths.from = this.sea.from;
  }

  traffic(state: RaceState, time: number, dt: number) {
    if (!state.boat.wreck && state.boat.recover <= 0) this.sea.ride(state.boat, time, dt);
    moveFerries(state, this.vessels, time, dt);
  }

  /** The boat can only move a few centimetres per tick. Cancel the step
   * into the bank and turn the bow along it, favouring the closest reach
   * with water ahead. Do not move along the voyage in a grounding. */
  coast(boat: Boat, previous: Point, tick: number) {
    const shore = this.chart.distance(boat.x, boat.z);
    const heads = this.chart.entrance(boat.x, boat.z);
    const berth = this.berths.clearance(boat.x, boat.z);
    // Whatever put her too close, always let the helm make headway back
    // out. Only a step that takes her no further clear is cancelled.
    const { x, z } = previous;
    const aground = shore < MIN_WATER && shore <= this.chart.distance(x, z);
    const outside = heads < HEADS_LIMIT && heads <= this.chart.entrance(x, z);
    const blocked = berth < HULL_ROOM && berth <= this.berths.clearance(x, z);
    if (aground || outside || blocked) {
      const entrance = heads < HEADS_LIMIT && shore >= MIN_WATER;
      boat.x = previous.x;
      boat.z = previous.z;
      if (boat.wreck) return "";
      this.fend(boat);
      if (boat.recover > 0) return "";
      const toward = this.clearCourse(boat);
      if (!entrance && tick - this.lastTouch > 90) {
        boat.impact = { tick, normal: unit(boat.heading), strength: clamp(boat.speed / 2.8, .2, .95) };
      }
      boat.heading = toward;
      boat.speed = Math.max(.32, boat.speed * (entrance ? .74 : .36));
      boat.leeway = boat.steer = 0;
      const repeat = tick - this.lastTouch < 90;
      this.lastTouch = tick;
      if (repeat) return "";
      if (entrance) return "Sydney Heads. Turning back into the harbour.";
      return berth < HULL_ROOM ? "Mind the moorings and wharves." : "Shallows! Steer out into deeper water.";
    }
    if (!boat.wreck && boat.recover <= 0) {
      this.metres += distance(previous.x, previous.z, boat);
      if (distance(boat.x, boat.z, this.track.at(-1)!) >= this.trackStep) {
        this.track.push({ x: boat.x, z: boat.z });
        // A day on the water should cost no more memory than the first hour.
        if (this.track.length > 4096) {
          for (let i = 1; i <= 2048; i++) this.track[i] = this.track[2 * i];
          this.track.length = 2049;
          this.trackStep *= 2;
        }
      }
    }
    if (!boat.wreck) this.fend(boat);
    if (heads > 250) this.warned = false;
    if (!this.warned && heads < 165) {
      this.warned = true;
      return "Sydney Heads ahead. Keep inside the line on your chart.";
    }
    return "";
  }

  /** A yacht swinging at her buoy can come down on a dinghy that is doing
   * nothing wrong. Hold off her topsides, never into a bank or a jetty.
   * Where there is no room to give, the yacht swings on over her. */
  private fend(boat: Boat) {
    const { x, z } = boat, gap = this.berths.clearance(x, z);
    if (gap >= HULL_ROOM) return;
    const east = this.berths.clearance(x + .05, z) - this.berths.clearance(x - .05, z);
    const north = this.berths.clearance(x, z + .05) - this.berths.clearance(x, z - .05);
    const slope = Math.hypot(east, north);
    if (!slope) return;
    const step = Math.min(HULL_ROOM - gap, FEND_STEP) / slope;
    const to = { x: x + east * step, z: z + north * step };
    const firm = Math.min(this.chart.distance(to.x, to.z) - MIN_WATER, this.chart.entrance(to.x, to.z) - HEADS_LIMIT,
      this.berths.pierClearance(to.x, to.z) - HULL_ROOM);
    if (firm >= 0 && this.berths.clearance(to.x, to.z) > gap) Object.assign(boat, to);
  }

  private room(x: number, z: number) {
    return Math.min(this.chart.distance(x, z) - MIN_WATER, this.chart.entrance(x, z) - HEADS_LIMIT,
      this.berths.clearance(x, z) - HULL_ROOM);
  }

  private clearCourse(boat: Boat) {
    const here = this.room(boat.x, boat.z);
    let best = -Infinity, bestExit = -1, heading = wrap(boat.heading + 180);
    for (let candidate = 0; candidate < 360; candidate += 5) {
      const d = unit(candidate);
      const space = (r: number) => this.room(boat.x + r * d.x, boat.z + r * d.z);
      // A jetty can be thinner than a boat length. Check that the very
      // next step takes us *away* from the face we just touched. Open
      // water on the far side must never win over a viable way out.
      let exit = 2;
      if (here < .4) {
        const opening = space(.05) - here;
        exit = opening > .012 && space(.6) > here + .08 ? 2 : opening > .003 ? 1 : 0;
      }
      if (exit < bestExit) continue;
      let score = -Math.abs(difference(candidate, boat.heading)) * .033;
      // In a tight corner the first push off may have to be upwind.
      if (Math.abs(difference(candidate, boat.from)) < 50) score -= 40;
      for (const reach of [1, 2, 4, 7, 14]) {
        score += clamp(space(reach), -2, reach * .54);
      }
      if (exit > bestExit || score > best) { bestExit = exit; best = score; heading = candidate; }
    }
    return heading;
  }

  /** Wait for the stern to pass, even at a wharf. The rescue crew can
   * then right the Sabot without moving her through any other hull. */
  right(boat: Boat) {
    for (const v of this.vessels) {
      const d = unit(v.heading), dx = boat.x - v.x, dz = boat.z - v.z;
      if (Math.abs(dx * d.x + dz * d.z) < v.stern + 2 &&
          Math.abs(dx * d.z - dz * d.x) < v.beam + 2) return false;
    }
    boat.from = this.sea.from;
    settle(boat, this.clearCourse(boat));
    return true;
  }
}

export function launchVoyage(state: RaceState, chart: HarbourChart, from: number, club = HOME, landmark?: Point) {
  if (!state.outing) throw Error("Only Free sail can launch from the club");
  const voyage = state.voyage = new Voyage(chart, from, state.wind.speed, club, landmark);
  const { boat } = state;
  Object.assign(boat, voyage.track[0], { from: voyage.sea.from, wind: voyage.sea.speed });
  state.wind.from = boat.from;
  let heading = 127;
  if (club !== HOME) {
    // The buoys and gates off the club are where a race there has them. The voyage is measured in harbour metres.
    boat.course = movedCourse(boat.course, club.start);
    for (const thing of [...state.buoys, ...state.outing.course.targets]) Object.assign(thing, onHarbour(club, thing));
    heading = bearingTo(boat.x, boat.z, club.start);
  }
  // Aim downriver, or out past the club's own start, bearing away just enough to fill the sail.
  settle(boat, sailable(landmark ? boat.from + 90 : heading, boat.from, 58));
  boat.boomSide = Math.sign(boat.boom);
  if (state.gusts) state.gusts = gustField(state.gusts.seed, { speed: state.wind.speed, from });
  return voyage;
}
