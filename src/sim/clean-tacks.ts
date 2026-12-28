import type { Boat, Tack } from "./boat";

/** Ticks she may point too close to the wind to sail in one tack, and ticks the whole tack may take. */
const STALLED = 240, TOO_LONG = 420;

/** Sampled with the other highlights at 5 Hz. A gybe doesn't count as a tack attempt. */
export class CleanTacks {
  private side?: Tack;
  /** When she turned up into the wind, and whether she has come through it since. */
  private began?: number;
  private through = false;
  total = 0;
  streak = 0;
  best = 0;
  strength = 0;

  reset() {
    this.side = this.began = undefined;
    this.through = false;
    this.streak = 0;
  }

  sample(boat: Boat, tick: number, angle: number) {
    const pointing = angle < 45;
    const taken = this.began === undefined ? 0 : tick - this.began;
    // Stopped head to wind, on either side of it, or fallen back the way she came.
    if (taken >= TOO_LONG || pointing && taken >= STALLED || this.through && this.side !== boat.tack) this.reset();
    // After a stall or rescue, establish a sailing side before recognising a crossing.
    if (!this.side && (pointing || boat.trimState !== "drawing")) return false;
    if (this.side && this.side !== boat.tack && angle < 75) {
      this.through = true;
      this.began ??= tick;
    } else if (pointing) this.began ??= tick;
    else if (!this.through) this.began = undefined;
    this.side = boat.tack;
    // A dinghy pointing as high as the game asks makes less way in a light breeze.
    const way = Math.min(1.45, .98 + .02 * boat.wind);
    if (!this.through || pointing || angle >= 80 || boat.trimState !== "drawing" ||
        Math.abs(boat.heel) >= 15 || boat.speed <= way || Math.abs(boat.steer) >= .1) return false;

    const quick = 1 - (tick - this.began!) / TOO_LONG;
    this.began = undefined;
    this.through = false;
    this.total++;
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    this.strength = .55 + .15 * quick + .15 * Math.min(1, boat.speed - way) + .05 * Math.min(3, this.streak - 1);
    return true;
  }
}
