import type { Boat, Tack } from "./boat";

/** Sampled with the other highlights at 5 Hz. A gybe doesn't count as a tack attempt. */
export class CleanTacks {
  private side?: Tack;
  private crossed?: number;
  total = 0;
  streak = 0;
  best = 0;
  strength = 0;

  reset() {
    this.side = this.crossed = undefined;
    this.streak = 0;
  }

  sample(boat: Boat, tick: number, angle: number) {
    if (this.crossed !== undefined && (tick - this.crossed >= 360 || this.side !== boat.tack)) {
      this.reset();
    }
    // After a stall or rescue, establish a sailing side before recognising a crossing.
    if (!this.side && (angle < 45 || boat.trimState !== "drawing")) return false;
    if (this.side && this.side !== boat.tack && angle < 75) this.crossed = tick;
    this.side = boat.tack;
    if (this.crossed === undefined || angle < 45 || angle >= 80 || boat.trimState !== "drawing" ||
        Math.abs(boat.heel) >= 15 || boat.speed <= 1.45 || Math.abs(boat.steer) >= .1) return false;

    const quick = 1 - (tick - this.crossed) / 360;
    this.crossed = undefined;
    this.total++;
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    this.strength = .55 + .15 * quick + .15 * Math.min(1, boat.speed - 1.45) + .05 * Math.min(3, this.streak - 1);
    return true;
  }
}
