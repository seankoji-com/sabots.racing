import { hullWaveGLSL } from "./hull-wave";
import { washGLSL } from "./wash";
import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Frustum, Matrix4, Vector3, Vector4, type Camera } from "three";
import { radians, unit } from "../../sim/math";
import { windToward, type Quality } from "../frame";
import type { Sea } from "../../harbour/weather";

// Wavelength (m), amplitude (m), propagation offset (degrees), initial phase.
// Longest waves only appear as centimetres of sheltered-river chop.
// Together with the ripples drawn on them (./fragment.ts) they are as steep as water measured at sea in 9 knots.
const CHOP = [
  [4.7, 0.050, -7, 0.6],
  [2.8, 0.038, 24, 2.4],
  [1.65, 0.024, -29, 5.1],
  [0.92, 0.011, 9, 3.7],
  [3.6, 0.028, -32, 4.2],
  [1.21, 0.013, 32, 0.2],
  [0.68, 0.006, -16, 2.8],
  [0.48, 0.003, 19, 1.6],
] as const;
const HORIZONTAL = 0.68;
/**
 * How far the crests are taken to bunch up for a given wave, so that the steepest few of these low ones break. Low
 * quality adds up only the four longest waves, whose crests bunch up less.
 */
export const FOLD_GAIN: Record<Quality, number> = { high: 1.7, low: 2.03 };
const NEAR_SPAN = 20;
const LOD = { start: 10, end: 18, startByWavelength: 4, endByWavelength: 15 };

export const RIVER_HORIZON = 0x8ca6ad;

// A single mesh with closely spaced quads under the chase camera. The quads
// widen continuously out to the photographic bank, with no joins between LODs.
// 16 cm on desktop, 25 cm on the tablet. The larger mesh, including its
// border, still fits in a 16-bit index buffer (253 by 253 vertices).
const gridHalf = (quality: Quality) => quality === "high" ? 125 : 80;
/** Spacing of the uniform lattice, before the shader spreads out the distant samples. */
export const gridStep = (quality: Quality) => NEAR_SPAN / gridHalf(quality);

export function createWaterGrid(quality: Quality) {
  // One spare row keeps even the shorter edge beyond the 1150 m fade when
  // the camera is halfway between two rows.
  const half = gridHalf(quality) + 1;
  const width = 2 * half + 1;
  const positions = new Float32Array(width * width * 3);
  const indices = new Uint16Array((width - 1) ** 2 * 6);
  for (let z = 0; z < width; z++) {
    for (let x = 0; x < width; x++) {
      const vertex = z * width + x;
      positions[vertex * 3] = x - half;
      positions[vertex * 3 + 2] = z - half;
    }
  }

  // Store patches in bearing order. Looking down the middle of that
  // sequence lets us skip the water behind the camera in one draw.
  // Both grids divide into 18 patches per side (14 or 9 quads each).
  const size = (width - 1) / 18;
  const extent = (cell: number) => {
    const m = cell * gridStep(quality);
    const u = Math.max(-1, Math.min(1, m / NEAR_SPAN));
    return m + 7 * u ** 9 + 1173 * u ** 65;
  };
  const patches: { x: number; z: number; bounds: Box3; bearing: number }[] = [];
  for (let z = -half; z < half; z += size) {
    for (let x = -half; x < half; x += size) {
      // The lattice can snap half a cell either way before stretching.
      // Leave room for Gerstner displacement, swell and crossing wakes.
      const bounds = new Box3(
        new Vector3(extent(x - .6) - .5, -3, extent(z - .6) - .5),
        new Vector3(extent(x + size + .6) + .5, 3, extent(z + size + .6) + .5),
      );
      // Sort from just behind the eye to keep the four nearest patches
      // together even when the camera looks almost straight down.
      patches.push({ x, z, bounds, bearing: Math.atan2(x + size / 2, size - z) });
    }
  }
  patches.sort((a, b) => a.bearing - b.bearing);
  let triangle = 0;
  for (const patch of patches) {
    for (let z = patch.z; z < patch.z + size; z++) {
      for (let x = patch.x; x < patch.x + size; x++) {
        const i = (z + half) * width + x + half;
        indices[triangle++] = i;
        indices[triangle++] = i + width;
        indices[triangle++] = i + 1;
        indices[triangle++] = i + 1;
        indices[triangle++] = i + width;
        indices[triangle++] = i + width + 1;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  const clip = new Matrix4(), local = new Matrix4(), view = new Frustum();
  const stride = size * size * 6;
  return Object.assign(geometry, {
    select(camera: Camera, scale = 1) {
      // The art studio allows wave heights well beyond the sailing range.
      if (Math.abs(scale) > 3) {
        geometry.setDrawRange(0, indices.length);
        return 1;
      }
      // A half-turn preserves every sample and each quad's diagonal.
      // Work relative to the eye in xz, with sea level fixed at y = 0.
      const eye = camera.matrixWorld.elements;
      const turn = eye[10] < 0 ? -1 : 1;
      local.makeScale(turn, 1, turn).setPosition(eye[12], 0, eye[14]);
      view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(local));
      let start = 0, end = patches.length;
      while (start < end && !view.intersectsBox(patches[start].bounds)) start++;
      while (end > start && !view.intersectsBox(patches[end - 1].bounds)) end--;
      geometry.setDrawRange(start * stride, (end - start) * stride);
      return turn;
    },
  });
}

const HULL_HALF_LENGTH = 0.9;
const HULL_HALF_BEAM = 0.5;
const TRAINS = 5;
/** A wave's slope along a hull from one end to the other: `k` waves per metre that way, over 2π. */
const across = (k: number, half: number) => Math.sin(k * half) / half;

export function createChop(quality: Quality) {
  const waves = CHOP.slice(0, quality === "high" ? 8 : 4);
  const vectors = waves.map(() => new Vector4());
  const phases = waves.map(([, , , phase]) => phase);
  const inverseNumbers = waves.map(([wavelength]) => wavelength / (2 * Math.PI));
  const wind = new Vector3();
  const centre = new Vector3();
  const trains = Array.from({ length: TRAINS }, () => new Vector4());
  let sea: Sea | undefined;
  function setSea(next: Sea | undefined, time: number) {
    sea = next;
    for (let i = 0; i < TRAINS; i++) {
      const w = sea?.waves[i];
      if (w) trains[i].set(w.x, -w.z, w.phase - w.omega * time, w.amplitude);
      else trains[i].set(0, 0, 0, 0);
    }
  }
  let previousFrom = NaN;
  let previousSpeed = NaN;

  let previousScale = 1;
  function setWind(from: number, speed: number, scale = 1) {
    if (from === previousFrom && speed === previousSpeed && scale === previousScale) return;
    previousScale = scale;
    previousFrom = from;
    previousSpeed = speed;
    windToward(from, wind);
    const strength = Math.min(1.07, Math.max(0, speed / 9)) * scale;
    for (const [i, [wavelength, amplitude, spread]] of waves.entries()) {
      const k = 2 * Math.PI / wavelength;
      const bearing = radians(from + 180 + spread);
      vectors[i].set(Math.sin(bearing) * k, -Math.cos(bearing) * k, amplitude * strength, Math.sqrt(9.81 * k));
    }
  }
  setWind(30, 9);

  function heightAt(x: number, z: number, time: number) {
    // Invert the horizontal Gerstner displacement before evaluating height at
    // a fixed scene point. The steepness sum stays below one, so it converges.
    let px = x;
    let pz = -z;
    let height = 0;
    for (let iteration = 0; iteration < 5; iteration++) {
      let offsetX = 0;
      let offsetZ = 0;
      height = 0;
      const radius = Math.max(Math.abs(px - centre.x), Math.abs(pz - centre.z));
      for (let i = 0; i < vectors.length; i++) {
        const wave = vectors[i];
        const inverseK = inverseNumbers[i];
        const start = LOD.start + LOD.startByWavelength * inverseK;
        const end = LOD.end + LOD.endByWavelength * inverseK;
        const t = Math.min(1, Math.max(0, (radius - start) / (end - start)));
        const amplitude = wave.z * (1 - t * t * (3 - 2 * t));
        const angle = wave.x * px + wave.y * pz - wave.w * time + phases[i];
        const offset = HORIZONTAL * amplitude * Math.cos(angle) * inverseK;
        offsetX += wave.x * offset;
        offsetZ += wave.y * offset;
        height += amplitude * Math.sin(angle);
      }
      const nextX = x - offsetX;
      const nextZ = -z - offsetZ;
      // Within a millimetre of settled: another round would not move the surface to see.
      const settled = Math.abs(nextX - px) + Math.abs(nextZ - pz) < 1e-3;
      px = nextX;
      pz = nextZ;
      if (settled) break;
    }
    if (sea) for (const w of sea.waves) {
      height += w.amplitude * Math.sin(w.x * x + w.z * z - w.omega * time + w.phase);
    }
    return height;
  }

  /**
   * Slope of the water under a hull at a sim-space point and heading, up toward the bow and up toward starboard.
   * Worked out from the waves themselves in one pass. Waves shorter than the hull pass under it without tipping it.
   */
  function slopeAt(x: number, z: number, heading: number, time: number, out = { fore: 0, side: 0 }) {
    const { x: ahead, z: north } = unit(heading);
    out.fore = out.side = 0;
    for (let i = 0; i < vectors.length; i++) {
      const wave = vectors[i];
      const rise = wave.z * Math.cos(wave.x * x - wave.y * z - wave.w * time + phases[i]);
      // Scene −z is north; starboard of a heading (x, z) is (z, −x).
      const fore = wave.x * ahead - wave.y * north;
      const side = wave.x * north + wave.y * ahead;
      out.fore += rise * across(fore, HULL_HALF_LENGTH);
      out.side += rise * across(side, HULL_HALF_BEAM);
    }
    if (sea) for (const w of sea.waves) {
      const rise = w.amplitude * Math.cos(w.x * x + w.z * z - w.omega * time + w.phase);
      out.fore += rise * across(w.x * ahead + w.z * north, HULL_HALF_LENGTH);
      out.side += rise * across(w.x * north - w.z * ahead, HULL_HALF_BEAM);
    }
    return out;
  }

  return { vectors, phases, trains, wind, centre, setWind, setSea, heightAt, slopeAt };
}

// Slide the indices over a fixed lattice. Stretching before snapping would
// shift the widely spaced vertices by the wrong amount on every cell crossing,
// making reflections pulse in a slow pan. Here a shared vertex has the same
// world coordinate on either side of the handover.
export const waterGridGLSL = /* glsl */ `
  vec2 waterGridPoint(vec2 cell, vec2 eye) {
    vec2 base = (floor(eye / GRID_STEP + 0.5) + cell) * GRID_STEP;
    // Ease out through the last metres of chop before stretching the
    // outer rows across the flat water. Clamp the spare row at the horizon.
    vec2 u = clamp((base - eye) / ${NEAR_SPAN}.0, -1.0, 1.0);
    vec2 u2 = u * u;
    vec2 u4 = u2 * u2;
    vec2 u8 = u4 * u4;
    vec2 u16 = u8 * u8;
    vec2 u32 = u16 * u16;
    return base + u * (7.0 * u8 + 1173.0 * (u32 * u32));
  }
`;

export const waveVertex = /* glsl */ `
  #include <common>
  ${waterGridGLSL}
  ${washGLSL}
  ${hullWaveGLSL}
  #include <shadowmap_pars_vertex>
  #include <fog_pars_vertex>
  uniform vec4 waves[WAVE_COUNT];
  uniform vec4 trains[${TRAINS}];
  uniform float phases[WAVE_COUNT];
  uniform float gridTurn;
  uniform float time;
  varying vec3 vWaterPosition;
  varying vec3 vWaterNormal;
  varying float vFold;
  varying float vHullLift;

  void main() {
    vec2 point = waterGridPoint(position.xz * gridTurn, cameraPosition.xz);
    vec2 displacement = vec2(0.0);
    vec2 slope = vec2(0.0);
    mat2 tangent = mat2(1.0);
    float height = 0.0;
    vec2 away = abs(point - cameraPosition.xz);
    float radius = max(away.x, away.y);
    for (int i = 0; i < WAVE_COUNT; ++i) {
      vec4 wave = waves[i];
      float k = length(wave.xy);
      vec2 direction = wave.xy / k;
      // Fade waves where the expanding mesh can no longer resolve them.
      float fade = 1.0 - smoothstep(
        ${LOD.start}.0 + ${LOD.startByWavelength}.0 / k,
        ${LOD.end}.0 + ${LOD.endByWavelength}.0 / k, radius);
      float angle = dot(wave.xy, point) - wave.w * time + phases[i];
      float s = sin(angle);
      float c = cos(angle);
      float amplitude = wave.z * fade;
      float pinch = ${HORIZONTAL} * amplitude * k * s;
      displacement += ${HORIZONTAL} * amplitude * c * direction;
      slope += amplitude * c * wave.xy;
      tangent -= pinch * mat2(direction * direction.x, direction * direction.y);
      height += amplitude * s;
    }
    // Longer wind sea and swell. Their phase travels through the entrance
    // and across tile boundaries without following camera or wind shifts.
    float steepCrest = 0.0;
    if (trains[0].w + trains[3].w > 0.0) {
      for (int i = 0; i < ${TRAINS}; ++i) {
        vec4 w = trains[i];
        float phi = dot(w.xy, point + displacement) + w.z;
        float k = length(w.xy);
        float end = 22.0 + 12.0 / k;
        float a = w.w * (1.0 - smoothstep(end * 0.55, end, radius));
        float rise = a * sin(phi);
        height += rise;
        // Wind ripples break more readily at the crest of a longer wave.
        steepCrest += k * rise;
        slope += w.xy * a * cos(phi);
      }
    }
    // How far the crests have bunched the surface together: 0 flat, toward 1 as a wave is about to break.
    vFold = FOLD_GAIN * (1.0 - (tangent[0].x * tangent[1].y - tangent[0].y * tangent[1].x));
    vFold += 0.9 * steepCrest;
    vec3 across = vec3(tangent[0].x, slope.x, tangent[0].y);
    vec3 along = vec3(tangent[1].x, slope.y, tangent[1].y);
    vWaterNormal = cross(along, across);
    vWaterPosition = vec3(point.x + displacement.x, height, point.y + displacement.y);
    #ifdef MOTOR
      vWaterPosition.y += ridgeScale(radius) * motorWash(vWaterPosition.xz).x;
    #endif
    vHullLift = pressureWave(vWaterPosition.xz, radius);
    vWaterPosition.y += vHullLift;
    vec4 worldPosition = vec4(vWaterPosition, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
    #include <fog_vertex>
  }
`;
