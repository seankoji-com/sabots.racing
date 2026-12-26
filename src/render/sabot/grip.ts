// The exported sailor has an open hand, with one pair of joints shared by
// four different lengths of finger. Curl the actual surface onto the round
// grip once, in bind space, before sharing it across the fleet and its LODs.
import { MathUtils, Vector3, type SkinnedMesh } from "three";
import type { RigMeasures } from "./sailor-rig";

const { lerp, smoothstep } = MathUtils;

export function closeHands(mesh: SkinnedMesh, hands: RigMeasures["hands"]) {
  const { geometry, skeleton } = mesh;
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  const changed = new Uint8Array(position.count);
  const v = new Vector3();
  for (const side of ["l", "r"] as const) {
    const wrist = skeleton.bones.findIndex((bone) => bone.name === "hand_" + side);
    const thumb = skeleton.bones.findIndex((bone) => bone.name === "thumb_" + side);
    if (wrist < 0 || thumb < 0) continue;
    const origin = new Vector3().setFromMatrixPosition(skeleton.boneInverses[wrist].clone().invert());
    const hand = hands[side];
    const f = new Vector3().fromArray(hand.finger);
    const p = new Vector3().fromArray(hand.palm);
    const a = new Vector3().crossVectors(f, p).multiplyScalar(side === "l" ? -1 : 1);
    const centre = new Vector3().fromArray(hand.grip).multiplyScalar(1000);
    const reach = centre.dot(f), depth = centre.dot(p);

    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).sub(origin);
      if (v.lengthSq() > .17 ** 2) continue;
      // Millimetres from the wrist along the middle finger, across the
      // knuckles toward the index finger, and out of the palm.
      const x = v.dot(f) * 1000, y = v.dot(a) * 1000, z = v.dot(p) * 1000;
      if (x < 28) continue;
      let pad = 0;
      for (let k = 0; k < 4; k++) {
        if (skinIndex.getComponent(i, k) === thumb) pad = skinWeight.getComponent(i, k);
      }
      // The little finger starts farther back. Fold the splayed fingers
      // together as they come round the 14 mm rubber handle.
      const span = Math.max(0, x - 73);
      const little = smoothstep(-y, 17 + .19 * span, 22 + .24 * span);
      const index = smoothstep(y, 14, 21);
      const bend = Math.max(0, x - reach + 10 * little + 2 * index);
      const angle = bend / (19.2 - little * 1.5);
      const flex = 5 + .12 * bend + .24 * Math.max(0, bend - 28) + 3 * little + index;
      const r = Math.max(13.5, 21.3 - .93 * (z - flex));
      const curl = smoothstep(x, 39, reach);
      let forward = lerp(x, reach + Math.sin(angle) * r - .04 * y, curl);
      const middle = lerp(-1.1 + .02 * (x - 95), -6.6 - .164 * (x - 90), index);
      const ring = lerp(.20 * (x - 85), 4 + .29 * (x - 87), little);
      let across = y + smoothstep(x, 74, 96) * lerp(middle, ring, smoothstep(-y, 2.4, 4.5));
      let out = lerp(z, depth - Math.cos(angle) * r, curl);
      // The thumb opposes the fingers, resting on the outer turn.
      const tuck = smoothstep(pad, .02, .84);
      const turn = 1.55 * tuck;
      forward = lerp(forward, x - 4.3 * tuck, tuck);
      const y0 = lerp(across, y, tuck) - 27, z0 = lerp(out, z, tuck) - 23;
      across = 27 + Math.cos(turn) * y0 - Math.sin(turn) * z0;
      out = 23 + Math.sin(turn) * y0 + Math.cos(turn) * z0;

      v.copy(origin).addScaledVector(f, forward * .001)
        .addScaledVector(a, across * .001).addScaledVector(p, out * .001);
      position.setXYZ(i, v.x, v.y, v.z);
      changed[i] = 1;
    }
  }
  // Keep the artist's split normals everywhere else.
  const source = normal.clone();
  geometry.computeVertexNormals();
  for (let i = 0; i < normal.count; i++) if (!changed[i]) normal.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
}
