import { DataTexture, LinearFilter, RGFormat, Vector3 } from "three";
import { crestLevel, crestOffset, ferrySpacing, type Vessel } from "../../harbour/ferries";
import { clamp, mix, type Point } from "../../sim/math";
import type { Quality } from "../frame";

// Deposit the *travelled* stern tracks into a small chart around the
// camera. Hull queries, vertex lift, foam and reflected normals see the
// same ridges. Fragment cost is independent of the number of ferries.
const REACH = 192;
export function createFerryWash(quality: Quality) {
  const size = quality === "high" ? 384 : 256;
  const step = REACH / size;
  const data = new Uint8Array(size * size * 2);
  const texture = new DataTexture(data, size, size, RGFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  const rect = new Vector3();
  let last = -Infinity;
  let previous: readonly Vessel[] | undefined;
  const edge = (p: number) => clamp(Math.floor(p / step), 0, size - 1);

  function lay(vessel: Vessel) {
    const spacing = ferrySpacing(vessel.beam);
    const line = vessel.wake;
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1], b = line[k];
      if (!a.strength && !b.strength) continue;
      const dx = a.x - b.x, dz = a.z - b.z;
      const len = Math.hypot(dx, dz);
      if (len < .1) continue;
      const across = Math.max(a.width, b.width) + 2;
      const rx = across * Math.abs(dz / len), rz = across * Math.abs(dx / len);
      const i0 = edge(Math.min(a.x, b.x) - rx - rect.x), i1 = edge(Math.max(a.x, b.x) + rx - rect.x);
      const j0 = edge(Math.min(a.z, b.z) - rz - rect.y), j1 = edge(Math.max(a.z, b.z) + rz - rect.y);
      for (let j = j0; j <= j1; j++) {
        const z = rect.y + (j + .5) * step - b.z;
        for (let i = i0; i <= i1; i++) {
          const x = rect.x + (i + .5) * step - b.x;
          const t = (x * dx + z * dz) / (len * len);
          if (t < 0 || t > 1) continue;
          const side = Math.abs(x * dz - z * dx) / len;
          const width = mix(b.width, a.width, t);
          const strength = crestLevel(crestOffset(width - side, spacing)) * mix(b.strength, a.strength, t);
          const froth = Math.max(0, 1 - side / (vessel.beam * .65 + width * .22)) * mix(b.foam, a.foam, t);
          const index = (j * size + i) * 2;
          data[index] = Math.max(data[index], Math.round(255 * strength * strength * (3 - 2 * strength)));
          data[index + 1] = Math.max(data[index + 1], Math.round(255 * froth));
        }
      }
    }
  }
  return {
    texture, rect,
    update(vessels: readonly Vessel[] | undefined, at: Point, time: number) {
      if (!vessels) { rect.z = 0; previous = undefined; return; }
      if (previous === vessels && time >= last && time - last < 1 / 40) return;
      previous = vessels;
      last = time;
      rect.set(Math.floor(at.x / step) * step - REACH / 2, Math.floor(at.z / step) * step - REACH / 2, 1 / REACH);
      data.fill(0);
      for (const v of vessels) if (Math.hypot(at.x - v.x, at.z - v.z) < 320) lay(v);
      texture.needsUpdate = true;
    },
    sample(x: number, z: number) {
      const u = (x - rect.x) / step - .5, v = (z - rect.y) / step - .5;
      const i = Math.floor(u), j = Math.floor(v);
      if (i < 0 || j < 0 || i >= size - 1 || j >= size - 1 || !rect.z) return 0;
      const a = (j * size + i) * 2, b = a + size * 2;
      return mix(mix(data[a], data[a + 2], u - i), mix(data[b], data[b + 2], u - i), v - j) / 255;
    },
  };
}
