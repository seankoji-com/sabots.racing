// Now and then a fish (a mullet, as the river has plenty) leaps clear of the water ahead of the boat and
// splashes back in. Looks only: the sim never knows.
import { BufferAttribute, type BufferGeometry, DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry, type Scene } from "three";
import { pipe, sheet } from "./craft/kit";
import { toWorld } from "./frame";
import { Bucket } from "./sabot/hull";
import type { SurfaceImpact } from "./water";

/** Seconds between leaps, at least and at most: a rare thing to spot. */
const GAP = [45, 120] as const;
/** Seconds a leap lasts, and its height and length in metres. */
const LEAP = 0.95;
const HEIGHT = 1.05;
const LENGTH = 1.8;
// At either end of the visible arc the entire tilted body must be
// underwater before it can be added to or removed from the scene.
const DIVE = .17;

// Two quadrature phases produce a travelling bend, strongest at the tail.
// Their normal offsets shear the other way, so the silver flank and its
// shadow follow the same movement.
function swim(geometry: BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const bends = [0, Math.PI / 2].map(phase => {
    const dx = new Float32Array(position.count * 3), dn = new Float32Array(dx.length);
    for (let i = 0; i < position.count; i++) {
      const s = (.24 - position.getZ(i)) / .58;
      const angle = 5 * s + phase;
      dx[3 * i] = .049 * s * s * Math.sin(angle);
      const slope = .049 * s * (2 * Math.sin(angle) + 5 * s * Math.cos(angle)) / .58;
      dn[3 * i + 2] = slope * normal.getX(i);
    }
    return { position: new BufferAttribute(dx, 3), normal: new BufferAttribute(dn, 3) };
  });
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = bends.map(bend => bend.position);
  geometry.morphAttributes.normal = bends.map(bend => bend.normal);
  return geometry;
}

export function createFish(scene: Scene) {
  const body = new Bucket();
  // Silver belly, slate back, a flash of the lateral line as the fish rolls.
  for (const [side, end, ink] of [[0, .21, 0x416273], [.21, .40, 0x85a4b2], [.40, .48, 0xb8ccd0],
    [.48, .505, 0x728d98], [.505, .71, 0xacc4ca], [.71, 1, 0xd6dbd9]]) {
    for (const sign of [-1, 1]) sheet(body, ink, 14, 4, (u, v) => {
      const a = Math.PI * (side + (end - side) * v);
      const girth = Math.sin(Math.PI * u) ** .56 * (1.29 - .66 * u);
      return [sign * .048 * girth * Math.sin(a), .064 * girth * Math.cos(a), .24 - u * .47];
    });
  }
  for (const sign of [-1, 1]) {
    body.add(new SphereGeometry(.012, 8, 6).translate(sign * .031, .013, .172), 0xa7a07d);
    body.add(new SphereGeometry(.008, 8, 6).translate(sign * .037, .014, .175), 0x0c1519);
    // The two lobes of the fork. Both come to a narrow point aft.
    sheet(body, 0x627b85, 7, 4, (u, v) => [.003 * Math.sin(2 * Math.PI * v),
      sign * (.086 * u * u + .026 * v * (1 - u)), -.258 - .079 * u + .072 * v * (1 - u)]);
    sheet(body, 0x9ab4ba, 4, 3, (u, v) => [sign * (.037 + .029 * u),
      -.006 - .029 * u + v * .025 * (1 - u), .125 - .112 * u]);
  }
  // Two swept fins on the back and a smaller one under the tail.
  for (const [z, y, h] of [[.038, .062, .045], [-.102, .04, .037], [-.095, -.042, -.032]]) {
    sheet(body, 0x698695, 4, 2, (u, v) => [0, y * (.64 + .44 * v) + h * v * (1 - u),
      z - .075 * u - .048 * v * (1 - u)]);
  }
  pipe(body, 0x667c7b, .003, [-.018, -.009, .218], [0, -.008, .238], [.018, -.009, .218]);
  const fish = new Mesh(swim(body.build()), new MeshStandardMaterial({
    vertexColors: true, roughness: .27, metalness: .24, side: DoubleSide,
  }));
  fish.name = "fish";
  fish.scale.setScalar(1.48);
  fish.castShadow = true;
  fish.visible = false;
  fish.userData.noReflect = true;
  scene.add(fish);

  let next = GAP[0] * (0.5 + Math.random());
  let started = -Infinity;
  let jumps = 0;
  let surface = 0;
  const from = { x: 0, z: 0 }, way = { x: 0, z: 1 };
  function splash(hits: SurfaceImpact[], since: number, x: number, z: number) {
    if (since < 0 || since >= 1.2) return;
    hits.push({ x, z, radius: .12 + since * .86,
      strength: (1 - since / 1.2) ** 1.24, spray: 252 * Math.max(0, 1 - since * 4.4) });
  }

  return {
    /** How many leaps so far and whether one is in the air, for checks. */
    status: () => ({ jumps, leaping: fish.visible }),
    /** Makes the next leap come at once (for checks and art). */
    soon(time: number) { next = time; },
    /**
     * Advances the leap at `time` seconds. A new one starts ahead of `boat` (sim metres, heading in degrees) where
     * `onWater` says there is water. Hidden when not `enabled`.
     */
    update(time: number, boat: { x: number; z: number; heading: number }, enabled: boolean,
      onWater: (x: number, z: number) => boolean, impacts: SurfaceImpact[],
      heightAt: (x: number, z: number, time: number) => number) {
      if (!enabled) {
        fish.visible = false;
        return;
      }
      if (time >= next && time - started > LEAP + 1.2) {
        // Somewhere the sailor will see it: ahead of the bow and off to one side.
        const ahead = 5 + Math.random() * 4, aside = (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 2);
        const h = boat.heading * Math.PI / 180;
        const x = boat.x + Math.sin(h) * ahead + Math.cos(h) * aside;
        const z = boat.z + Math.cos(h) * ahead - Math.sin(h) * aside;
        next = time + GAP[0] + Math.random() * (GAP[1] - GAP[0]);
        if (onWater(x, z)) {
          started = time + DIVE;
          surface = heightAt(x, z, time);
          jumps++;
          from.x = x;
          from.z = z;
          const swim = Math.random() * Math.PI * 2;
          way.x = Math.sin(swim);
          way.z = Math.cos(swim);
        }
      }
      const since = time - started, t = since / LEAP;
      fish.visible = since >= -DIVE - 1e-6 && since <= LEAP + DIVE;
      if (fish.visible) {
        const x = from.x + way.x * LENGTH * t, z = from.z + way.z * LENGTH * t;
        toWorld(x, z, surface + HEIGHT * 4 * t * (1 - t), fish.position);
        const beat = 22 * t, power = 1 - .46 * Math.sin(Math.PI * t);
        fish.morphTargetInfluences![0] = power * Math.cos(beat);
        fish.morphTargetInfluences![1] = -power * Math.sin(beat);
        // Nose up leaving the water, nose down going back in, with a flick of the tail.
        // Local +Z is the nose: turned to the sim's direction of travel (sim north is Three −Z).
        fish.rotation.set(-Math.atan2(HEIGHT * 4 * (1 - 2 * t), LENGTH), Math.atan2(way.x, -way.z), 0.25 * Math.sin(t * 18), "YXZ");
      }
      // The nose meets the surface about 70 ms before the middle of the fish.
      splash(impacts, since + .07, from.x, from.z);
      splash(impacts, since + .07 - LEAP, from.x + way.x * LENGTH, from.z + way.z * LENGTH);
    },
  };
}
