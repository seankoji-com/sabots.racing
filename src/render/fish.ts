// Now and then a fish (a mullet, as the river has plenty) leaps clear of the water ahead of the boat and
// splashes back in. Looks only: the sim never knows.
import { BufferAttribute, type BufferGeometry, Color, DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry, type Scene } from "three";
import { pipe, type Point, sheet } from "./craft/kit";
import { toWorld } from "./frame";
import { smoothstep } from "./sabot/dims";
import { dimSkyLight } from "./sabot/skylight";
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

// A flat forehead and full shoulders, narrowing to a wrist before the fork.
// u runs nose to tail and a from the back (0) to the belly (pi).
function flank(sign: number, u: number, a: number): Point {
  const girth = Math.sqrt(1 - Math.exp(-19 * u)) * (1 - .69 * smoothstep(.36, .965, u));
  const x = .046 * girth * (1 - .28 * smoothstep(.5, .96, u)) * (1 - smoothstep(.935, 1, u));
  const y = .060 * girth * (.76 + .24 * smoothstep(0, .38, u));
  return [sign * x * Math.sin(a), .004 - .013 * (1 - u) ** 3 + y * Math.cos(a), .24 - .491 * u];
}

// The six dark scale rows stop at the gill cover. Bake them into the flank
// so their contrast survives a roll without a separate sheet over the fish.
function scales(geometry: BufferGeometry, count: number) {
  const { position, color } = geometry.attributes;
  const back = new Color(0x192d30), shoulder = new Color(0x456666);
  const silver = new Color(0x9eafb4), belly = new Color(0xdcdace), ink = new Color();
  const bronze = new Color(0xb1a579), tail = new Color(0x465f60);
  for (let i = 0; i < count; i++) {
    const u = Math.max(0, (.24 - position.getZ(i)) / .491);
    const top = flank(1, u, 0)[1], bottom = flank(1, u, Math.PI)[1];
    const latitude = (top - position.getY(i)) / Math.max(.0001, top - bottom);
    const a = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * latitude))) / Math.PI;
    ink.copy(back).lerp(shoulder, smoothstep(.04, .34, a))
      .lerp(silver, smoothstep(.23, .49, a)).lerp(belly, smoothstep(.57, .87, a));
    ink.lerp(bronze, .48 * (1 - smoothstep(.12, .26, u)) * (1 - smoothstep(.0, .24, Math.abs(a - .47))));
    ink.lerp(tail, smoothstep(.79, .99, u));
    const cheek = Math.exp(-1280 * (u - .205) ** 2 - 21 * (a - .57) ** 2);
    ink.multiplyScalar(1 + .26 * cheek);
    const rows = smoothstep(.25, .3, a) * (1 - smoothstep(.55, .61, a)) * smoothstep(.22, .30, u);
    const stripe = .5 + .5 * Math.cos(40 * Math.PI * a);
    const bright = 1 + (.035 + .10 * rows) * Math.sin(168 * u + Math.round(40 * a) * 2.32);
    ink.multiplyScalar((1 - .54 * rows * stripe) * bright);
    color.setXYZ(i, ink.r, ink.g, ink.b);
  }
}

/** The fan of lighter and darker rays, converging where the fin meets the body. */
function fin(body: Bucket, tint: number, rays: number, surface: (u: number, v: number) => Point) {
  const ink = new Color();
  for (let i = 0; i < rays; i++) {
    const shade = i === 0 ? .75 : (i % 2 ? .97 : 1.14) * (1 + .4 * i / rays);
    sheet(body, ink.setHex(tint).multiplyScalar(shade).getHex(), 1, 5, (u, v) => surface((i + u) / rays, v));
  }
}

function mullet() {
  const body = new Bucket();
  for (const sign of [-1, 1]) sheet(body, 0xffffff, 42, 40, (u, v) => flank(sign, u ** 1.42, v * Math.PI));
  const skin = body.vertices;
  for (const sign of [-1, 1]) {
    const [x, y, z] = flank(sign, .12, 1.18);
    const disc = (offset: number, r: number, hex: number) =>
      body.add(new SphereGeometry(r, 14, 9).scale(.43, 1, 1).translate(x + offset * sign, y, z), hex);
    disc(.0003, .0127, 0x263736);
    disc(.0025, .0108, 0x9b885b);
    disc(.0045, .0077, 0x080f12);
    body.add(new SphereGeometry(.0019, 7, 5).translate(x + .008 * sign, y + .003, z + .003), 0xe6faff);
    const lip: Point[] = [], gill: Point[] = [];
    for (let i = 0; i <= 6; i++) {
      lip.push(flank(sign, .063 * i / 6, 1.7 + .087 * Math.sin(i * .54)));
      const fold = flank(sign, .202 + .023 * Math.sin(Math.PI * i / 6), 1.16 + i * .205);
      fold[0] -= sign * .0018 * ((i - 3) / 3) ** 4;
      gill.push(fold);
    }
    pipe(body, 0x3a4340, .00124, ...lip);
    pipe(body, 0x5b6863, .00103, ...gill);

    // Forked tail, meeting the body and the opposite lobe across the middle.
    fin(body, 0x526b6a, 19, (u, v) => {
      const leading = -.185 - .152 * u, trailing = -.274 - .063 * u * u;
      return [.016 * Math.sin(2 * Math.PI * v) * u * (1 - u), sign * .069 * u, leading + (trailing - leading) * v];
    });
    // Paired pectoral and pelvic fins swept back against the flank.
    fin(body, 0x506262, 14, (u, v) => [
      sign * (.042 + .016 * v + .006 * Math.sin(u * Math.PI) * v),
      .015 - .013 * v - .024 * u * (1 - .52 * v) + .0025 * Math.sin(Math.PI * v),
      .127 - .099 * v - .019 * u + .072 * u ** 2 * v - .012 * Math.sin(Math.PI * u) * v,
    ]);
    fin(body, 0x728381, 8, (u, v) => [sign * (.012 + .02 * v), -.036 - .028 * v - .011 * u,
      .065 - .076 * v - .027 * u + .044 * u * u * v]);
  }
  // A high first dorsal, soft second dorsal and matching anal fin.
  for (const [z, y, h] of [[.042, .061, .047], [-.101, .038, .036], [-.084, -.032, -.034]]) {
    fin(body, 0x4b6263, 16, (u, v) => [
      v * .006 * Math.sin(u * 3.4), y * (.53 + .36 * v) + h * v * (.22 + .8 * (1 - u) ** 2 - .36 * u ** 5),
      z - .078 * u - .028 * v - .008 * v * Math.cos(Math.PI * u) + .008 * v * u ** 5,
    ]);
  }
  const geometry = body.build();
  scales(geometry, skin);
  const fish = new Mesh(swim(geometry), new MeshStandardMaterial({
    vertexColors: true, roughness: .265, metalness: .34, side: DoubleSide,
  }));
  dimSkyLight(fish);
  return fish;
}

export function createFish(scene: Scene) {
  const fish = mullet();
  fish.name = "fish";
  fish.scale.setScalar(1.48);
  fish.castShadow = true;
  fish.visible = false;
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
