import type { PartyScene } from "./party";
import { Vector3, type Camera } from "three";
import type { Boat } from "../sim/boat";
import { clamp, radians, type Point } from "../sim/math";
import type { RaceState } from "../sim/race";
import { rescuePose, wreckAge, type Pass } from "../sim/wash";
import { toWorld } from "../render/frame";
import type { BowContact, SampledSea } from "../render/water/encounter";
import type { RivalPosition } from "./mix";

export interface SoundFrame extends SampledSea, PartyScene {
  birds: readonly (Point & { y: number })[];
  /** Reduced motion shows a settled wreck without a passing rescue launch. */
  still?: boolean;
  /** When Unity has already sampled the bow for spray, use that impulse directly. */
  bow?: BowContact;
}

export function engineNote(pass: Pass, boat: Boat, { distance, pan }: RivalPosition) {
  const fast = pass.kind === "Speedboat", large = pass.stern > 20;
  const pitch = fast ? 104 : pass.kind === "Cruiser" ? 66 : large ? 40 : 52;
  const revs = clamp(pass.speed / (fast ? 9 : pass.kind === "Cruiser" ? 6.5 : 8), 0, 1.2);
  const dx = boat.x - pass.x, dz = boat.z - pass.z, d = Math.max(1, Math.hypot(dx, dz));
  const along = (heading: number) => (dx * Math.sin(radians(heading)) + dz * Math.cos(radians(heading))) / d;
  const closing = pass.speed * along(pass.heading) - boat.speed * along(boat.heading);
  const hz = pitch * (.72 + .28 * revs) * 343 / (343 - closing);
  const range = large ? 94 : pass.kind === "RiverCat" ? 54 : 30;
  const near = 1 / (1 + (distance / range) ** 2);
  const level = (fast ? .30 : large ? .29 : .24) * (.34 + .66 * revs) * near;
  return { pass, hz, level, revs, near, pan: clamp(pan, -1, 1) * .85 };
}

export type EngineNote = ReturnType<typeof engineNote>;

/** The camera can be off the stern, at the tiller or looking back. Keep
 * the same sim-to-scene axis conversion as the picture in all three. */
export function createListener() {
  const point = new Vector3(), front = new Vector3();
  const birds: (RivalPosition & { ahead: number })[] = [];
  const motors: EngineNote[] = [];
  const launch: Pass = {
    kind: "Speedboat", x: 0, z: 0, heading: 0, speed: 0, stern: 2.4, age: 0, leg: 0, seen: false, clean: false,
  };
  let primary: Pass | undefined, secondary: Pass | undefined;
  // Allow a small lead before replacing a voice at a busy terminal.
  const priority = (note: EngineNote) => note.level * (note.pass === primary || note.pass === secondary ? 1.15 : 1);
  function consider(note: EngineNote) {
    if (note.level < .003) return;
    if (!motors.length || priority(note) > priority(motors[0])) {
      if (motors.length) motors[1] = motors[0];
      motors[0] = note;
    } else if (!motors[1] || priority(note) > priority(motors[1])) motors[1] = note;
  }
  return (race: RaceState, camera: Camera, right: Vector3, frame: SoundFrame) => {
    front.set(0, 0, -1).applyQuaternion(camera.quaternion);
    birds.length = frame.birds.length;
    for (let i = 0; i < birds.length; i++) {
      const pose = frame.birds[i];
      toWorld(pose.x, pose.z, pose.y, point).sub(camera.position);
      const bird = birds[i] ??= { distance: 0, pan: 0, ahead: 0 };
      bird.distance = point.length();
      point.normalize();
      bird.pan = point.dot(right);
      bird.ahead = point.dot(front);
    }
    // Traffic warnings still belong to the simulation's one dangerous
    // crossing. Let the two loudest engines carry independently of it.
    motors.length = 0;
    const vessels = race.voyage?.vessels;
    if (vessels) for (const pass of vessels) {
      toWorld(pass.x, pass.z, 1.5, point).sub(camera.position);
      if (point.lengthSq() > 450 * 450) continue;
      // The sound radiates along a big hull, not just from its centre.
      const east = Math.sin(radians(pass.heading)), south = -Math.cos(radians(pass.heading));
      const along = clamp(east * point.x + south * point.z, -.7 * pass.stern, .7 * pass.stern);
      point.x -= east * along;
      point.z -= south * along;
      const distance = point.length();
      consider(engineNote(pass, race.boat, { distance, pan: point.normalize().dot(right) }));
    }
    if (!frame.still && race.boat.wreck?.kind === "RiverCat") {
      const age = wreckAge(race, race.boat)!;
      const pose = rescuePose(race.boat, age);
      if (pose.visible) {
        const { x, z, heading, speed } = pose;
        Object.assign(launch, { x, z, heading, speed, age });
        toWorld(x, z, .48, point).sub(camera.position);
        consider(engineNote(launch, race.boat, { distance: point.length(), pan: point.normalize().dot(right) }));
      }
    }
    primary = motors[0]?.pass;
    secondary = motors[1]?.pass;
    const normal = race.boat.impact?.normal;
    const impactPan = normal && (right.x * normal.x - right.z * normal.z);
    return { frame, birds, motors, impactPan };
  };
}

export type SoundField = ReturnType<ReturnType<typeof createListener>>;
