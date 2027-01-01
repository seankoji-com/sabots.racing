import type { Boat } from "../../sim/boat";
import { clamp, radians, type Point } from "../../sim/math";
import { bowWave } from "./hull-wave";
import type { Slap } from "./slap";

export interface SampledSea {
  time: number;
  heightAt(x: number, z: number, time: number): number;
  slaps?: readonly Slap[];
}

const fullCrest = bowWave(2.6);
export interface Waterline extends Point {
  time: number;
  port: number;
  starboard: number;
  lastBreak: number;
  impulse: number;
}

/** Sample both shoulders relative to the heaving hull. A swell lifting the
 * whole boat makes no slap. A steep front overtaking one rail does. */
export function bowContact(b: Boat, sea: SampledSea, previous: Waterline | undefined) {
  const { time } = sea;
  const h = radians(b.heading), east = Math.sin(h), north = Math.cos(h);
  const level = sea.heightAt(b.x, b.z, time);
  const x = b.x + .81 * east, z = b.z + .81 * north;
  const port = sea.heightAt(x - .39 * north, z + .39 * east, time) - level;
  const starboard = sea.heightAt(x + .39 * north, z - .39 * east, time) - level;
  const dt = previous ? time - previous.time : 0;
  const continuous = previous && dt >= 0 && dt <= .35 && Math.hypot(b.x - previous.x, b.z - previous.z) < 2;
  const rising = (now: number, then: number) => clamp((now - then) / Math.max(1 / 180, dt), 0, 1.4);
  const left = continuous ? rising(port, previous.port) : 0;
  const right = continuous ? rising(starboard, previous.starboard) : 0;
  const climb = Math.max(left, right);
  const crest = bowWave(b.speed, b.heel) / fullCrest;
  const lift = (port + starboard) * .5;
  // A crest pushing up the stem compresses the bow wave, then frees
  // the forefoot as the hull runs down the back of the wave.
  const load = clamp(crest * (1 + 4.5 * lift) + .43 * climb, 0, 1.5);
  const rail = clamp(4 * (starboard - port) + .6 * (right - left), -1, 1);
  let lastBreak = continuous ? previous.lastBreak : -Infinity;
  let strength = 0, side = right > left ? 1 : -1;
  if (continuous && dt > 0 && time - lastBreak > .18) {
    // Collisions already have their own knock and splash. Only waves sound here.
    for (const hit of sea.slaps ?? []) if (!hit.impact && hit.boat === b && hit.strength > strength) {
      strength = hit.strength;
      side = hit.out.x * north - hit.out.z * east;
    }
    // Lesser breakers leave no spray. Trigger on the crossing only, so a
    // long crest or a high refresh rate never produces a burst of knocks.
    if (!strength && climb > .14 && Math.max(port, starboard) >= .018 && Math.max(previous.port, previous.starboard) < .018) {
      strength = clamp((.09 + .66 * climb) * (.55 + .65 * crest), .08, .90);
      if (Math.abs(right - left) < .04) side = rail;
    }
    if (strength) lastBreak = time;
  }
  const impulse = strength ? side * strength : continuous ? previous.impulse : 0;
  return { waterline: { x: b.x, z: b.z, port, starboard, time, lastBreak, impulse }, load, climb, rail, side, strength };
}

export type BowContact = ReturnType<typeof bowContact>;
