import { CanvasTexture, LinearFilter, Vector2 } from "three";
import type { Boat } from "../../sim/boat";
import { ROWING_LANES, rowingPose } from "../../sim/rowers";
import { bladeReach, CREW, LOCK, seatAt, strokeAt } from "../craft/stroke";
import { yawFor, type Quality } from "../frame";

export const WAKE_SPAN = 64;
const WAKE_LIFE = 4;
/** Seconds the broken water straight astern lasts, between the arms. */
const CHURN_LIFE = 2.6;

export function createWakeMask(quality: Quality) {
  const canvas = document.createElement("canvas");
  // The map carries the spreading ridges. Finer bubbles are drawn on the water itself.
  const size = quality === "high" ? 320 : 192;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  const origin = new Vector2();
  const clocks = new WeakMap<Boat, { sim: number; render: number }>();
  const brush = document.createElement("canvas");
  brush.width = brush.height = 32;
  const paint = brush.getContext("2d")!;
  const edge = paint.createRadialGradient(16, 16, 1, 16, 16, 16);
  edge.addColorStop(0, "white");
  edge.addColorStop(0.55, "rgba(255,255,255,0.65)");
  edge.addColorStop(1, "rgba(255,255,255,0)");
  paint.fillStyle = edge;
  paint.fillRect(0, 0, 32, 32);
  let painted = false;
  let lastPaint = -Infinity;
  let lastOriginX = NaN;
  let lastOriginZ = NaN;
  const WAKE_INTERVAL = 1 / 30;

  // Each spoon leaves a small patch of broken water where it pulled. Working
  // backwards from race time keeps those puddles still when the camera pans
  // and makes a seek in a replay land on exactly the same water.
  function sculls(time: number, scale: number) {
    for (const lane of ROWING_LANES) {
      const now = rowingPose(time, lane);
      if (Math.abs(now.x - origin.x - WAKE_SPAN / 2) > 50 || Math.abs(-now.z - origin.y - WAKE_SPAN / 2) > 50) continue;
      const stamp = (x: number, z: number, w: number, d: number, strength: number) => {
        ctx.globalAlpha = strength;
        ctx.drawImage(brush, x - w / 2, z - d / 2, w, d);
        painted = true;
      };
      for (let i = 0; i < 17; i++) {
        const age = i * .11, pose = i ? rowingPose(time - age, lane) : now;
        const yaw = yawFor(pose.heading), cos = Math.cos(yaw) * scale, sin = Math.sin(yaw) * scale;
        ctx.setTransform(cos, -sin, sin, cos, (pose.x - origin.x) * scale, (-pose.z - origin.y) * scale);
        const old = (1 - i / 17) ** 1.6;
        stamp(0, 5.66, .45 + age * .68, 1.22, .32 * old);
        for (const side of [-1, 1]) {
          stamp(side * (.23 + age * .82), -4.52, .52 + .36 * age, 1.23, .21 * old);
        }
        for (let k = 0; k < CREW; k++) {
          const { sweep, pressure, height } = strokeAt(time - age, lane, k);
          if (pressure < .05) continue;
          const reach = bladeReach(height);
          const z = seatAt(k) + LOCK.z - reach * Math.sin(sweep);
          const width = .53 + .52 * age;
          const port = LOCK.x + reach * Math.cos(sweep);
          for (const side of [-1, 1]) stamp(side * port, z, width, width * .88, pressure * old * .24);
        }
      }
    }
  }

  function update(boats: readonly Boat[], cameraX: number, cameraZ: number, time: number, rowingTime?: number | null) {
    const scale = size / WAKE_SPAN;
    const nextX = Math.round(cameraX * scale) / scale - WAKE_SPAN / 2;
    const nextZ = Math.round(cameraZ * scale) / scale - WAKE_SPAN / 2;
    const jumped = Math.abs(nextX - lastOriginX) > 4 || Math.abs(nextZ - lastOriginZ) > 4;
    if (!jumped && time >= lastPaint && time - lastPaint < WAKE_INTERVAL) return;
    lastPaint = time;
    lastOriginX = nextX;
    lastOriginZ = nextZ;
    // Snapping the origin to a texel keeps thin wake crests stable as the camera moves.
    origin.set(nextX, nextZ);
    if (painted) ctx.clearRect(0, 0, size, size);
    const wasPainted = painted;
    painted = false;
    for (const boat of boats) {
      let clock = clocks.get(boat);
      if (clock?.sim !== boat.time) {
        clock = { sim: boat.time, render: time };
        clocks.set(boat, clock);
      }
      for (const point of boat.wake) {
        const age = boat.time - point.time + time - clock.render;
        if (age < 0 || age >= WAKE_LIFE) continue;
        const x = (point.x - origin.x) * scale;
        const z = (-point.z - origin.y) * scale;
        if (x < -40 || x > size + 40 || z < -40 || z > size + 40) continue;
        const heading = Math.atan2(-point.direction.z, point.direction.x);
        const energy = Math.min(1, point.power / 2.65);
        const fade = (1 - age / WAKE_LIFE) ** 1.3 * energy;
        // Keep the fast reach visible in the track through a slow tack. Use the speed
        // when this crest broke, so old foam doesn't disappear as the bow turns upwind.
        const breaking = Math.max(0, (energy - .5) * 2);
        const foam = fade * (1 + 1.45 * breaking * breaking);
        // For each shed crest, spread the two arms at about 19° to the track.
        const spread = 0.31 + age * point.power * 0.34;
        const length = 0.25 + point.power * 0.26 + age * 0.08;
        // Keep the phase with each parcel of water after it leaves the boat. The
        // outer crests curl away, breaking up earlier on one side than the other.
        const phase = point.time * 8.1 + point.x * .9 - point.z * .47;
        const eddy = Math.sin(phase - age * 1.4);
        for (const side of [-1, 1]) {
          const roll = Math.sin(phase * .68 + side * 1.6 - age * .8);
          const tear = Math.sin(phase * 1.32 + side * 2.1) * roll;
          ctx.setTransform(scale, 0, 0, scale, x, z);
          ctx.rotate(heading);
          ctx.translate(-0.16 * age, side * (spread + roll * (.04 + .055 * age)));
          ctx.rotate(-side * (.33 + .17 * tear));
          // Cover two or three texels on both qualities so a diagonal cannot turn into beads.
          const width = Math.max(0.47 + .17 * age + .09 * roll, (quality === "high" ? 2.6 : 1.8) / scale);
          ctx.globalAlpha = Math.min(1, foam * (.31 + .22 * tear));
          ctx.drawImage(brush, -length / 2, -width / 2, length, width);
        }
        if (age < CHURN_LIFE) {
          ctx.setTransform(scale, 0, 0, scale, x, z);
          ctx.rotate(heading);
          ctx.globalAlpha = Math.min(1, (.55 + .20 * eddy) * foam * (1 - age / CHURN_LIFE));
          // The water her transom drags along, spreading as it settles.
          const width = .72 + .28 * age;
          ctx.drawImage(brush, -length * .57, (.13 * eddy - .5) * width, length * 1.14, width);
        }
        painted = true;
      }
    }
    if (rowingTime != null) sculls(rowingTime, scale);
    ctx.resetTransform();
    if (painted || wasPainted) texture.needsUpdate = true;
  }
  return { texture, origin, update };
}
