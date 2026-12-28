import { Vector3 } from "three";
import { radians } from "../../sim/math";
import { MeshBuilder } from "../environment/build";

export const STEEL = 0x374147, RIVET = 0x536065, STONE = 0xa0998b, GRANITE = 0xc3b7a4;
export const WHITE = 0xf4f1de, INK = 0x2a3437, RED = 0xbb3725;

// Build in a local right/up/forward frame. Chart north is -Z in Three.
export function site(x: number, north: number, heading: number, b = new MeshBuilder()) {
  const angle = radians(heading), s = Math.sin(angle), c = Math.cos(angle);
  const at = (side: number, y: number, along: number) =>
    new Vector3(x + c * side + s * along, y, -north + s * side - c * along);
  const box = (side: number, y: number, along: number, w: number, h: number, l: number, tone: number, top?: number) =>
    b.box(at(side, y, along), new Vector3(w, h, l), -angle, tone, top);
  const bar = (a: Vector3, d: Vector3, w: number, tone = STEEL, depth = w) => b.bar(a, d, w, tone, depth);
  return { at, box, bar, b };
}
