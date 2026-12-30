// Silver gulls wheeling over the river.
// All the birds are one mesh whose points are moved on the CPU each frame, so they cost a single draw call.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, MathUtils, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Scene } from "three";
import { toWorld } from "./frame";
import { SHOULDER, silverGull, WING } from "./silver-gull";
import { dimSkyLight } from "./sabot/skylight";

/** One bird's place in the air at a moment, in sim coordinates: metres east, north and up, and its compass heading. */
export interface GullPose { x: number; z: number; y: number; heading: number; bank: number; flap: number; recovery: number }

export const BIRDS = 6;
/**
 * Where gull `index` is at `time` seconds, circling `centre`. Pure, and a function of time alone: a replay sees
 * the same birds at the same tick, and a paused game holds them still.
 */
export function gullPose(index: number, time: number, centre: { x: number; z: number }): GullPose {
  // Each bird has its own circle, height, pace and direction, fixed by its number.
  const seed = index * 2.399963;
  const turn = index % 2 ? -1 : 1;
  const radius = 17 + 9 * ((index * 0.618) % 1) + 4 * Math.sin(time * 0.05 + seed);
  const pace = (0.21 + 0.07 * ((index * 0.37) % 1)) * turn;
  const angle = seed + time * pace;
  // The circle's own centre wanders, so the flock never looks like a carousel.
  const drift = 9;
  const x = centre.x + Math.sin(time * 0.031 + seed) * drift + Math.sin(angle) * radius;
  const z = centre.z + Math.cos(time * 0.027 + seed * 1.7) * drift + Math.cos(angle) * radius;
  // Low enough to cross the chase camera's view of the far bank, and clear of a Sabot's 3.4 m mast.
  const glide = 5.2 + 2.4 * ((index * 0.71) % 1) + 0.8 * Math.sin(time * 0.23 + seed * 3);
  // Flying round a circle clockwise from above, the tangent is the angle plus a quarter turn.
  const heading = ((angle + turn * Math.PI / 2) * 180 / Math.PI % 360 + 360) % 360;
  // A gull flaps a few beats, then glides on set wings.
  const cycle = (time * 0.19 + index * 0.37) % 1;
  const beating = cycle < 0.42 ? Math.sin(Math.PI * cycle / 0.42) ** 2 : 0;
  const phase = time * (15 + .65 * Math.sin(seed)) + seed;
  const flap = beating * Math.sin(phase) * .72 + (1 - beating) * .16;
  const recovery = beating * Math.cos(phase);
  const y = glide - .023 * beating * Math.sin(phase);
  const bank = turn * Math.atan(radius * pace * pace / 9.81) * 1.45 + .039 * Math.sin(angle * 1.7);
  return { x, z, y, heading, bank, flap, recovery };
}

/** The point the birds circle. It follows the boat at a walking pace. */
export function createFlock() {
  const centre = { x: 0, z: 0 };
  let placed = false;
  return (dt: number, boat: { x: number; z: number }) => {
    const dx = boat.x - centre.x, dz = boat.z - centre.z;
    // A new race, or a replay that jumps: start over the boat rather than chase across the river.
    if (!placed || Math.hypot(dx, dz) > 90) {
      centre.x = boat.x;
      centre.z = boat.z;
      placed = true;
    } else {
      const follow = 1 - Math.exp(-dt * 0.35);
      centre.x += dx * follow;
      centre.z += dz * follow;
    }
    return centre;
  };
}

/** The chase camera can rise right into the flock. Fade the whole bird before a wing crosses the lens. */
export const gullFade = (range: number) => Math.fround(MathUtils.smoothstep(range, 3.4, 6.4));

/**
 * Where each rib of a wing is in the beat: metres out and up from the middle of the bird, its slope and its twist.
 * The wrist leads on recovery and the hand opens for the downstroke. March along the spar in fixed lengths so neither
 * wing stretches, even at the top of the beat.
 */
export function beatWing<Rib extends { out: number }>(ribs: readonly Rib[], pose: Pick<GullPose, "flap" | "recovery">,
  place: (rib: Rib, reach: number, lift: number, angle: number, twist: number) => void) {
  let reach = SHOULDER, lift = .023, last = 0;
  for (const rib of ribs) {
    const { out } = rib;
    const hand = MathUtils.smoothstep(out, .44, .64);
    const angle = pose.flap + .092 * Math.sin(out * 8.8) +
      hand * (.34 * pose.flap - .31 - .61 * pose.recovery);
    const span = (out - last) * (WING - SHOULDER);
    reach += span * Math.cos(angle);
    lift += span * Math.sin(angle);
    last = out;
    place(rib, reach, lift, angle, .31 * pose.recovery * out);
  }
}

export function createGulls(scene: Scene) {
  const model = silverGull();
  const size = model.points.length;
  const positions = new Float32Array(BIRDS * size * 3);
  const colours = new Float32Array(BIRDS * size * 4);
  const normals = new Float32Array(BIRDS * size * 3);
  const index: number[] = [];
  for (let bird = 0; bird < BIRDS; bird++) {
    colours.set(model.colours, bird * size * 4);
    for (const vertex of model.index) index.push(bird * size + vertex);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(index);
  const position = new BufferAttribute(positions, 3), normal = new BufferAttribute(normals, 3);
  position.setUsage(DynamicDrawUsage);
  normal.setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  const colour = new BufferAttribute(colours, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("color", colour);
  geometry.setAttribute("normal", normal);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({
    vertexColors: true, roughness: .93, transparent: true, alphaTest: .01,
  }));
  dimSkyLight(mesh);
  mesh.name = "gulls";
  mesh.userData.noReflect = true;
  // The points move every frame, so the bounding sphere would be stale; the flock is always near the camera.
  mesh.frustumCulled = false;
  scene.add(mesh);

  const at = new Vector3();
  const follow = createFlock();

  // Apply the same rigid rotation to the skin and its normals. No triangles or normals to rebuild per frame.
  const rotation = new Matrix3(), transform = new Matrix4(), angles = new Euler(0, 0, 0, "YZX");
  const body = new Matrix3(), base = new Vector3(), p = new Vector3();
  function turn(pitch: number, yaw: number, roll: number) {
    rotation.setFromMatrix4(transform.makeRotationFromEuler(angles.set(pitch, yaw, roll)));
  }
  function move(first: number, start: number, end: number) {
    const m = rotation.elements;
    for (let i = start; i < end; i++) {
      const point = model.points[i], n = model.normals[i];
      position.setXYZ(first + i,
        m[0] * point.x + m[3] * point.y + m[6] * point.z + base.x,
        m[1] * point.x + m[4] * point.y + m[7] * point.z + base.y,
        m[2] * point.x + m[5] * point.y + m[8] * point.z + base.z);
      normal.setXYZ(first + i,
        m[0] * n.x + m[3] * n.y + m[6] * n.z,
        m[1] * n.x + m[4] * n.y + m[7] * n.z,
        m[2] * n.x + m[5] * n.y + m[8] * n.z);
    }
  }

  const poses: GullPose[] = [];
  return {
    mesh, poses,
    /**
     * Moves the flock for `time`. The birds circle a point that follows the boat at a walking pace, so they keep
     * the sailor company round the course without ever seeming tied to the mast.
     */
    update(time: number, dt: number, boat: { x: number; z: number }, visible: boolean, lens: Vector3) {
      mesh.visible = visible;
      poses.length = visible ? BIRDS : 0;
      if (!visible) return;
      const centre = follow(dt, boat);
      for (let bird = 0; bird < BIRDS; bird++) {
        const pose = poses[bird] = gullPose(bird, time, centre);
        toWorld(pose.x, pose.z, pose.y, at);
        const alpha = gullFade(at.distanceTo(lens));
        const first = bird * size;
        if (colour.getW(first) !== alpha) {
          for (let i = first; i < first + size; i++) colour.setW(i, alpha);
          colour.needsUpdate = true;
        }
        const yaw = -pose.heading * Math.PI / 180, roll = -pose.bank;
        turn(0, yaw, roll);
        body.copy(rotation);
        base.copy(at);
        move(first, 0, model.body);

        for (const { side, ribs } of model.wings) {
          beatWing(ribs, pose, ({ start, end, pivot }, reach, lift, angle, twist) => {
            base.set(side * reach, lift, pivot.z).applyMatrix3(body).add(at);
            turn(twist, yaw, roll + side * angle);
            base.sub(p.copy(pivot).applyMatrix3(rotation));
            move(first, start, end);
          });
        }
      }
      normal.needsUpdate = true;
      position.needsUpdate = true;
    },
  };
}
