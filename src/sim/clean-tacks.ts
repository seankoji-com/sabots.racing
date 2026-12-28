import type { Boat, Tack } from "./boat";
import { difference } from "./math";

/** Ticks she may point too close to the wind to sail without turning `TURNING` degrees nearer the new tack, and ticks to get going once through it. */
const STALLED = 180, TURNING = 15, RECOVERY = 360;

/** Sampled with the other highlights at 5 Hz. A gybe doesn't count as a tack attempt. */
export class CleanTacks {
  private side?: Tack;
  private crossed?: number;
  /** While she points too close to the wind: which way takes her through, and how far round she had got when. */
  private turned?: { way: -1 | 1; heading: number; tick: number };
  total = 0;
  streak = 0;
  best = 0;
  strength = 0;

  reset() {
    this.side = this.crossed = this.turned = undefined;
    this.streak = 0;
  }

  sample(boat: Boat, tick: number, angle: number) {
    const pointing = angle < 45;
    if (!pointing) this.turned = undefined;
    else if (!this.turned) this.turned = { way: (this.side ?? boat.tack) === "port" ? -1 : 1, heading: boat.heading, tick };
    // A slow tack keeps coming round. A stalled boat swings to and fro, which gets her nowhere.
    else if (this.turned.way * difference(boat.heading, this.turned.heading) >= TURNING) {
      this.turned.heading = boat.heading;
      this.turned.tick = tick;
    }
    // Stopped head to wind on either side of it, too slow to get going again, or fallen back the way she came.
    if (this.turned && tick - this.turned.tick >= STALLED ||
        this.crossed !== undefined && (tick - this.crossed >= RECOVERY || this.side !== boat.tack)) this.reset();
    // After a stall or rescue, establish a sailing side before recognising a crossing.
    if (!this.side && (pointing || boat.trimState !== "drawing")) return false;
    if (this.side && this.side !== boat.tack && angle < 75) this.crossed = tick;
    this.side = boat.tack;
    // A dinghy pointing as high as the game asks makes less way in a light breeze.
    const way = Math.min(1.45, .98 + .02 * boat.wind);
    if (this.crossed === undefined || pointing || angle >= 80 || boat.trimState !== "drawing" ||
        Math.abs(boat.heel) >= 15 || boat.speed <= way || Math.abs(boat.steer) >= .1) return false;

    const quick = 1 - (tick - this.crossed) / RECOVERY;
    this.crossed = undefined;
    this.total++;
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    this.strength = .55 + .15 * quick + .15 * Math.min(1, boat.speed - way) + .05 * Math.min(3, this.streak - 1);
    return true;
  }
}
