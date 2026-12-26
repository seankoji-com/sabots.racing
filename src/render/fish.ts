// Now and then a fish (a mullet, as the river has plenty) leaps clear of the water ahead of the boat and
// splashes back in. Looks only: the sim never knows.
import { DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry, type Scene } from "three";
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

export function createFish(scene: Scene) {
  const body = new Bucket();
  // Silver belly, slate back, a flash of the lateral line as the fish rolls.
  for (const [side, end, ink] of [[0, .21, 0x416273], [.21, .40, 0x85a4b2], [.40, .48, 0xb8ccd0],
    [.48, .505, 0x728d98], [.505, 1, 0xe3eaec]]) {
    for (const sign of [-1, 1]) sheet(body, ink, 14, 4, (u, v) => {
      const a = Math.PI * (side + (end - side) * v);
      const girth = Math.sin(Math.PI * u) ** .56 * (1.29 - .66 * u);
      return [sign * .048 * girth * Math.sin(a), .064 * girth * Math.cos(a), .24 - u * .47];
    });
  }
  for (const sign of [-1, 1]) {
    body.add(new SphereGeometry(.011, 8, 5).translate(sign * .029, .013, .172), 0x111c1f);
    // The two lobes of the fork. Both come to a narrow point aft.
    sheet(body, 0x587787, 5, 4, (u, v) => [.006 * u * u,
      sign * (.08 * u + .022 * v * (1 - u)), -.218 - u * .119 + .033 * v * (1 - u)]);
    sheet(body, 0x9ab4ba, 4, 3, (u, v) => [sign * (.037 + .029 * u),
      -.006 - .029 * u + v * .025 * (1 - u), .125 - .112 * u]);
  }
  pipe(body, 0x667c7b, .003, [-.018, -.009, .218], [0, -.008, .238], [.018, -.009, .218]);
  const fish = new Mesh(body.build(), new MeshStandardMaterial({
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
  const from = { x: 0, z: 0 }, way = { x: 0, z: 1 };
  function splash(hits: SurfaceImpact[], since: number, x: number, z: number) {
    if (since < 0 || since >= 1.2) return;
    hits.push({ x, z, radius: .11 + since * .91,
      strength: (1 - since / 1.2) ** 1.24, spray: 170 * Math.max(0, 1 - since * 5) });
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
      onWater: (x: number, z: number) => boolean, impacts: SurfaceImpact[]) {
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
          started = time;
          jumps++;
          from.x = x;
          from.z = z;
          const swim = Math.random() * Math.PI * 2;
          way.x = Math.sin(swim);
          way.z = Math.cos(swim);
        }
      }
      const t = (time - started) / LEAP;
      fish.visible = t >= 0 && t <= 1;
      if (fish.visible) {
        const x = from.x + way.x * LENGTH * t, z = from.z + way.z * LENGTH * t;
        toWorld(x, z, -0.12 + HEIGHT * 4 * t * (1 - t), fish.position);
        // Nose up leaving the water, nose down going back in, with a flick of the tail.
        // Local +Z is the nose: turned to the sim's direction of travel (sim north is Three −Z).
        fish.rotation.set(-Math.atan2(HEIGHT * 4 * (1 - 2 * t), LENGTH), Math.atan2(way.x, -way.z), 0.25 * Math.sin(t * 18), "YXZ");
      }
      const since = time - started;
      splash(impacts, since, from.x, from.z);
      splash(impacts, since - LEAP, from.x + way.x * LENGTH, from.z + way.z * LENGTH);
    },
  };
}
