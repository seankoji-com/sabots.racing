// The player's own sail thins where it stands between the lens and the way ahead, so the next mark and the boats beyond
// it show through. Only that part of the cloth does: the rest keeps its colour and number.
import { Vector2, type Vector3 } from "three";
import type { Boat } from "../sim/boat";
import { unit } from "../sim/math";
import { ease } from "./sabot/dims";

/** Degrees to either side of straight ahead where the cloth is thinnest, and from where it is whole. */
export const CLEAR_WITHIN = 3.5;
export const WHOLE_BEYOND = 10;
/** How much of the cloth is taken away straight ahead. unity/Assets/Shaders/Sail.shader has these three too. */
export const THINNED = 0.62;
/** Metres in front of the boat that count as straight ahead. The lens stands to one side of her. */
const AHEAD = 60;

export class ClearView {
  /**
   * Toward the way ahead from the lens, over the water, in the scene's x and z. Its length is how far the view has
   * opened, from 0 with the sail whole to 1.
   */
  readonly ahead = new Vector2();
  private readonly way = new Vector2(0, -1);
  private open = 0;

  /**
   * @param boat the player's boat, or null where nobody is looking past her sail.
   * @param turned degrees the sailor has turned the view from ahead, as `ChaseCamera.viewOffset`.
   */
  update(lens: Vector3, boat: Pick<Boat, "x" | "z" | "heading"> | null, turned: number, dt: number, jump: boolean) {
    const want = boat ? 1 : 0;
    this.open = jump ? want : ease(this.open, want, 5, dt);
    if (Math.abs(want - this.open) < 0.004) this.open = want;
    if (boat) {
      const way = unit(boat.heading + turned);
      // Sim z is north and Three's −Z is north.
      this.way.set(boat.x + way.x * AHEAD - lens.x, -(boat.z + way.z * AHEAD) - lens.z).normalize();
    }
    this.ahead.copy(this.way).multiplyScalar(this.open);
  }
}

/** Fragment code that thins `diffuseColor`. Needs `uniform vec2 clearAhead`, a `ClearView`'s `ahead`. */
export const CLEAR_AHEAD = /* glsl */ `
  if (length(clearAhead) > 0.) {
    // Back from the lens's axes to the scene's, and flat on the water.
    vec2 cloth = normalize((vec4(-vViewPosition, 0.) * viewMatrix).xz);
    float aside = atan(abs(cloth.x * clearAhead.y - cloth.y * clearAhead.x), dot(cloth, clearAhead));
    diffuseColor.a *= 1. - ${THINNED.toFixed(2)} * length(clearAhead)
      * (1. - smoothstep(radians(${CLEAR_WITHIN.toFixed(1)}), radians(${WHOLE_BEYOND.toFixed(1)}), aside));
  }`;
