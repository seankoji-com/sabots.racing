// One clock for the rowers, the oars and the puddles the blades leave behind.
import { clamp } from "../../sim/math";

export const CREW = 4;
export const seatAt = (k: number) => (k - (CREW - 1) / 2) * 1.36;
export const LOCK = { x: .79, y: .415, z: .4 };
export const SPOON = 1.87;
/** Horizontal distance from the gate to the spoon at a given height above the wave. */
export const bladeReach = (height: number) => Math.sqrt(SPOON ** 2 - (height - LOCK.y) ** 2);
export const PERIOD = 2 * Math.PI / 2.9;
const drive = .39;

function ease(a: number, b: number, x: number) {
  const s = clamp((x - a) / (b - a), 0, 1);
  return s * s * (3 - 2 * s);
}

// A nearly constant hand speed, with short, smooth reversals.
function pull(t: number, ramp: number) {
  const u = Math.min(t, 1 - t);
  const d = (u < ramp ? u * u / (2 * ramp) : u - ramp / 2) / (1 - ramp);
  return t < .5 ? d : 1 - d;
}

/** The catch is phase zero. Legs lead the drive, hands lead the longer recovery. */
export function strokeAt(seconds: number, lane: number, seat: number) {
  const turns = seconds / PERIOD + lane * .16 + (seat - 1.5) * .003;
  const phase = turns - Math.floor(turns);
  const pulling = phase < drive;
  const t = pulling ? phase / drive : (phase - drive) / (1 - drive);
  const slide = pulling ? 1 - ease(0, .75, t) : ease(.39, 1, t);
  const lean = -.32 + .79 * (pulling ? 1 - ease(.22, .92, t) : ease(.115, .71, t));
  // Advancing the handle roughly evenly fore and aft keeps the buried blade
  // nearly stationary in the river as the boat runs past it.
  const travel = pulling ? pull(t, .10) : 1 - pull(t, .27);
  const sweep = Math.asin(.775 - 1.34 * travel);
  const square = pulling ? 1 : 1 - ease(.02, .15, t) + ease(.74, .93, t);
  const catchPhase = phase > .8 ? phase - 1 : phase;
  const pressure = ease(-.023, .024, catchPhase) * (1 - ease(drive - .038, drive + .024, catchPhase));
  // Square the spoons before dropping them. They travel flat on the way up the slide.
  const height = .162 + (pulling ? 0 : .026 * Math.sin(t * Math.PI)) - .266 * pressure;
  return { slide, lean, sweep, square, pressure, height, phase };
}
