import type { Vector4 } from "three";
import { CRESTS, SLOPE, SPACING, TRAIL } from "../../sim/wash";
import { smoothstep } from "../sabot/dims";

/** Height of the ridges, metres. */
export const RIDGE = 0.26;
// Outside the dense grid a single vertex could lift metres of otherwise
// flat water. Let the fragment shader carry the slope and foam on its own.
const FULL = 17, FLAT = 23;
export const ridgeScale = (radius: number) => RIDGE * (1 - smoothstep(FULL, FLAT, radius));
export const ridgeHeight = (radius: number, strength: number) => ridgeScale(radius) * smoothstep(0, 1, strength);

/** Height under a hull, spray or mark in scene coordinates. Race physics
 * uses straight crests. The rendered ones wander and break up as they spread,
 * so follow motorWash below, right down to the weaker side of each ridge. */
export function washLift(motor: Vector4, x: number, z: number, radius: number) {
  if (radius >= FLAT || (motor.z === 0 && motor.w === 0)) return 0;
  const dx = x - motor.x, dz = z - motor.y;
  const back = -(dx * motor.z + dz * motor.w);
  if (back <= 0 || back >= TRAIL) return 0;
  const across = -dx * motor.w + dz * motor.z;
  const side = 1.7 * smoothstep(-1.2, 1.2, -across);
  const loose = Math.min(1, back / 16);
  const inset = SLOPE * back - Math.abs(across) + loose *
    (0.30 * Math.sin(back * 0.29 + side) + 0.16 * Math.sin(back * 0.71 + 2 * side + 1.1));
  const crest = Math.min(CRESTS - 1, Math.max(0, Math.round(inset / SPACING)));
  const wave = 1 - Math.abs(inset - crest * SPACING) / 1.2;
  if (wave <= 0) return 0;
  const swell = 1 - 0.45 * loose * (0.5 + 0.5 * Math.sin(back * 0.47 - crest * 2.1 + 3 * side))
    * (0.6 + 0.4 * Math.sin(back * 1.13 + crest * 4));
  return ridgeHeight(radius, wave) * swell * smoothstep(0, 1.2, back) * Math.min(1, (TRAIL - back) / 15);
}

// Same stern-relative coordinates as washAt. x = crest height fraction, y = propeller foam.
export const washGLSL = /* glsl */ `
  float ridgeScale(float radius) {
    return ${RIDGE} * (1.0 - smoothstep(${FULL}.0, ${FLAT}.0, radius));
  }
  uniform vec4 motor;
  #ifdef MOTOR
    uniform sampler2D ferryWashMap;
    uniform vec3 ferryRect;
  #endif
  vec2 motorWash(vec2 p) {
    #ifdef MOTOR
      if (ferryRect.z > 0.0) {
        vec2 uv = (vec2(p.x, -p.y) - ferryRect.xy) * ferryRect.z;
        float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
        return textureLod(ferryWashMap, uv, 0.0).rg * (1.0 - smoothstep(0.39, 0.5, edge));
      }
    #endif
    if (motor.z == 0.0 && motor.w == 0.0) return vec2(0.0);
    vec2 delta = p - motor.xy;
    float back = -dot(delta, motor.zw);
    if (back <= 0.0 || back >= ${TRAIL}.0) return vec2(0.0);
    float lateral = dot(delta, vec2(-motor.w, motor.z));
    float across = abs(lateral);
    // No crest runs dead straight: each wanders a little as it spreads, more the further it has come from the boat.
    // Blend the two phases through the wash. A hard switch here jolts
    // a hull moving across the propeller line even in a gentle roll.
    float side = 1.7 * smoothstep(-1.2, 1.2, -lateral);
    float loose = min(1.0, back / 16.0);
    float inset = ${SLOPE} * back - across + loose * (0.30 * sin(back * 0.29 + side) + 0.16 * sin(back * 0.71 + 2.0 * side + 1.1));
    float crest = clamp(floor(inset / ${SPACING} + 0.5), 0.0, ${CRESTS - 1}.0);
    float wave = max(0.0, 1.0 - abs(inset - crest * ${SPACING}) / 1.2);
    float churn = (1.0 - smoothstep(0.4 + back * 0.03, 1.5 + back * 0.13, across)) * (1.0 - smoothstep(4.0, 42.0, back));
    // Rounded over its top and into its foot, as a rolling wave is.
    wave *= wave * (3.0 - 2.0 * wave);
    // Nor is it the same height all along: it rises and sinks as the waves that make it up pass through one another.
    wave *= 1.0 - 0.45 * loose * (0.5 + 0.5 * sin(back * 0.47 - crest * 2.1 + 3.0 * side)) * (0.6 + 0.4 * sin(back * 1.13 + crest * 4.0));
    return vec2(wave * smoothstep(0.0, 1.2, back) * min(1.0, (${TRAIL}.0 - back) / 15.0), churn);
  }
`;
