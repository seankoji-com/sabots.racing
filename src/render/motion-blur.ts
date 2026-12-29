import type { Quality } from "./frame";

export const BLUR_KEY = "tom-tom-motion-blur";

/** Touch includes iPads requesting a desktop site. A manual choice survives quality changes. */
export function blurChoice(saved: string | null, quality: Quality, touchPoints: number) {
  if (saved === "1" || saved === "0") return saved === "1";
  return quality === "high" && touchPoints === 0;
}

/** Half the distance travelled while the shutter is open, in metres: a 1/14 s exposure, long enough to see. Fades in after a slow tack. */
export function shutterTravel(speed: number, enabled: boolean, reduced: boolean) {
  if (!enabled || reduced || speed <= 1.2) return 0;
  return Math.min(speed, 3.6) / 28 * Math.min(1, (speed - 1.2) / 1.2);
}

/** Eases the shutter to where it should be over a third of a second, so blur never arrives in one frame. No time passing sets it there. */
export function easeShutter(now: number, goal: number, dt: number) {
  const most = dt * .4;
  return dt ? now + Math.max(-most, Math.min(most, goal - now)) : goal;
}
