// The rowing quads as the original draws them, laid out as Unity's one jointed rower. Shared by the baker and the packet.
import type { InstancedMesh, Object3D } from "three";
import { CREW } from "../../src/render/craft/stroke";

export { CREW };
/** The places a rower's parts can be: trunk, head, two oars, two hands, then both thighs, shins, upper arms and forearms. */
export const JOINTS = 14;
/** What a vertex of the rower is dyed with: nothing, the crew's shirt, the rower's skin, or hair that follows the skin a little. */
export const PLAIN = 0, SHIRT = 1, SKIN = 2, HAIR = 3;

/** Each kind of part, how many of it a rower has, and the first of a rower's joints it moves with. */
export function crewParts(scene: Object3D) {
  const batches = scene.getObjectByName("rowing-quads")!.children as InstancedMesh[];
  // Three for the hull, the oars, the oars again under water, then the rest of the rower.
  if (batches.length !== 12) throw Error("Unexpected rowing quad");
  const [gloss, matt, metal, oars, , trunks, heads, hands, ...limbs] = batches;
  const parts = [
    { mesh: trunks, each: 1, joint: 0 }, { mesh: heads, each: 1, joint: 1 },
    { mesh: oars, each: 2, joint: 2 }, { mesh: hands, each: 2, joint: 4 },
    ...limbs.map((mesh, i) => ({ mesh, each: 2, joint: 6 + 2 * i })),
  ];
  return { hull: [gloss, matt, metal], oars, trunks, heads, parts };
}
