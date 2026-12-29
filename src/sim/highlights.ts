import { raceProgress } from "./boat";
import type { RaceState } from "./race";
import { difference } from "./math";
import { CleanTacks } from "./clean-tacks";

/** Sample at 5 Hz. Crossing tracks swap places briefly, so wait for a clear lead. */
export class Highlights {
  private ahead = new Set<number>();
  private level = new Map<number, number>();
  readonly tacks = new CleanTacks();
  private flat = 0;
  private nextCall = 0;
  passes = new Set<number>();
  get cleanTacks() { return this.tacks.total; }
  tackUntil = 0;
  streak = false;
  caughtGust = false;
  cheer = "";
  until = 0;

  private interruptedAt = -1;
  interruptTack(tick: number) {
    this.interruptedAt = tick;
    this.tacks.reset();
    this.tackUntil = 0;
  }

  observe({ boat, rivals, tick, wind, sailors }: RaceState, tacksOnly = false) {
    if (boat.recover || boat.wreck || sailors[0].penalty || sailors[0].recalled) {
      this.flat = 0;
      this.interruptTack(tick);
      this.level.clear();
      return;
    }
    if (tick % 12 || !boat.phase || boat.finished) return;
    const drawing = boat.trimState === "drawing" && Math.abs(boat.heel) < 15;
    const angle = Math.abs(difference(boat.heading, boat.from));
    const reward = (text: string) => {
      if (tick < this.nextCall) return;
      this.cheer = text;
      this.until = tick + 120;
      this.nextCall = tick + 360;
    };
    // A new tack gets immediate feedback even if a gust just earned a cheer.
    // Automatic turns change heading before the next step updates the sail side.
    if (tick !== this.interruptedAt && this.tacks.sample(boat, tick, angle)) {
      this.tackUntil = tick + 120;
      // Only while the tack has its say. A boat tacking up a beat would otherwise never hear another cheer.
      this.nextCall = Math.max(this.nextCall, tick + 120);
      this.until = 0;
    }
    if (tacksOnly) return;
    this.flat = drawing ? this.flat + 12 : 0;
    if (!this.streak && this.flat >= 600) {
      this.streak = true;
      reward("Nice balance! Ten seconds flat with a full sail.");
    }
    if (drawing && !this.caughtGust && boat.wind > wind.speed * 1.13) {
      this.caughtGust = true;
      reward("Nice! You caught a gust and kept her flat.");
    }
    const progress = raceProgress(boat);
    rivals.forEach((other, i) => {
      if (!other.phase || other.finished) return;
      const lead = progress - raceProgress(other);
      if (lead < -.008) this.ahead.add(i);
      if (!this.ahead.has(i)) return;
      if (lead < .008) { this.level.delete(i); return; }
      const since = this.level.get(i) ?? tick;
      this.level.set(i, since);
      if (tick - since < 90) return;
      this.ahead.delete(i);
      this.level.delete(i);
      this.passes.add(i);
      reward("Nice pass! You’re ahead of " + other.entry!.name + ".");
    });
  }
}
