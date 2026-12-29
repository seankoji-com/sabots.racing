import {
  BufferAttribute, BufferGeometry, Color, DataTexture, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  RingGeometry, Vector3,
} from "three";
import type { HarbourChart } from "../../harbour/chart";
import { fromShed } from "../../harbour/clubs";
import { CROSSINGS } from "../../harbour/crossings";
import { clamp, mix, unit, type Point } from "../../sim/math";
import { hash, type EnvironmentData } from "../environment/data";
import { MeshBuilder, sceneryMaterial } from "../environment/build";
import { surfaceMaterial, type GroundShade } from "../environment/surface";
import type { Lighting } from "../environment/sun";
import type { Quality } from "../frame";
import type { ShoreMask } from "../water";

const COLOURS = [0x686642, 0x607144, 0x405332, 0x79934c, 0xd2be90, 0xb5a080, 0x9b9589, 0x615c41, 0x928e83, 0xa8a198];
const rock = new Color(0xb4a080), dry = new Color(0xd7c295);
const curve = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function onHeads(x: number, z: number) {
  return (x > 10900 && z > 1300 && z < 3560) || (x > 10200 && z > -1300 && z < 520);
}

/** Ground shared by the terrain, buildings, shoreline and the chase camera.
 * The club keeps its surveyed banks. The coarser elevation tiles record
 * treetops and roofs as well as ground, so taper them towards the water. */
export class Ground {
  river?: EnvironmentData;
  constructor(readonly chart: HarbourChart) {}

  height(x: number, z: number, inland = -this.chart.distance(x, z), kind = this.chart.landUse(x, z)) {
    const h = this.natural(x, z, inland, kind);
    // A clubhouse and its rigging deck stand on level ground, with a bank sloping up behind them.
    return h > 1 && inland < 185 ? Math.max(1, Math.min(h, 1 + .75 * (fromShed(x, z) - 9))) : h;
  }

  private natural(x: number, z: number, inland: number, kind: number) {
    // Seaward of the data extent the terrain must continue under water.
    if (x > this.chart.data.extent.east - 64) return -6;
    const local = this.river && x * x + z * z < 1650 ** 2 ? this.river : undefined;
    if (local && x * x + z * z < 890 ** 2) return local.ground(x, z);
    const sand = kind === 4;
    const cliff = !sand && onHeads(x, z);
    const coastal = inland < 0 ? Math.max(-6, inland * (sand ? .18 : 1.4))
      : sand ? inland * .116 : Math.min(inland * 1.6, 1.55 + inland * .092);
    let h = coastal;
    if (inland > 0) {
      let top = this.chart.elevation(x, z);
      // The DEM includes the Opera House roofs and the bridge roadway.
      if (Math.abs(x - 4185) < 96 && Math.abs(z + 2212) < 95) top = 3;
      // Station and wharf aprons are flat, then climb back to street level.
      if (Math.abs(x - 3794) < 230 && Math.abs(z + 2625) < 165)
        top = mix(2.1, top, curve(0, 76, Math.max(Math.abs(x - 3794) - 154, Math.abs(z + 2625) - 88)));
      if (Math.abs(x - 10582) < 117 && Math.abs(z - 4102) < 109)
        top = mix(2.1, top, curve(0, 32, Math.max(Math.abs(x - 10582) - 85, Math.abs(z - 4102) - 77)));
      if (Math.abs(x - 5150) < 57 && Math.abs(z + 1965) < 52) top = 4;
      if (Math.abs(x - 3741) < 43 && Math.abs(z + 1265) < 60) top = 3;
      if (Math.abs(x - 10276) < 32 && Math.abs(z - 412) < 35) top = 10;
      const rise = cliff ? 13 : sand ? 52 : kind === 9 ? 47 : 36;
      if (cliff && x > 11750 && z < 3200) top = Math.max(top, 34 + 22 * curve(11750, 12200, x));
      h = mix(coastal, Math.max(Math.min(3.5, coastal), top), curve(0, rise, inland));
    }
    return local ? mix(local.ground(x, z), h, curve(890, 1650, Math.hypot(x, z))) : h;
  }
}

// Nested, world-aligned grids. At the junction every second vertex is
// snapped to the coarser edge, so there are no cracks between rings.
// Mesh count, vertex storage and rebuild cost are independent of trip length.
export function* buildTerrain(ground: Ground, at: Point, quality: Quality) {
  const n = quality === "high" ? 128 : 80;
  const stride = n + 1;
  const levels = quality === "high" ? 5 : 6;
  const count = stride * stride * levels;
  const points = new Float32Array(count * 3), colours = new Float32Array(count * 3);
  const surface = new Float32Array(count * 4);
  const indices: number[] = [];
  const { chart } = ground;
  const colour = new Color();
  for (let level = 0; level < levels; level++) {
    const step = 4 << level;
    const first = level * stride * stride;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const inner = n / 4, outer = n - inner;
        if (level && j > inner && j < outer && i > inner && i < outer) continue;
        const x = at.x + (i - n / 2) * step, z = at.z + (j - n / 2) * step;
        const p = first + j * stride + i;
        const inland = -chart.distance(x, z), kind = chart.landUse(x, z);
        let y = ground.height(x, z, inland, kind);
        if (level < levels - 1) {
          if ((i === 0 || i === n) && j % 2) y = .5 * (ground.height(x, z - step) + ground.height(x, z + step));
          if ((j === 0 || j === n) && i % 2) y = .5 * (ground.height(x - step, z) + ground.height(x + step, z));
        }
        points[3 * p] = x; points[3 * p + 1] = y; points[3 * p + 2] = -z;
        const beach = kind === 4;
        const paved = kind === 6 || kind === 9;
        const bank = curve(1, beach ? 24 : 11, inland);
        colour.setHex(COLOURS[kind] ?? COLOURS[1]).lerp(beach ? dry : rock, 1 - bank);
        colour.multiplyScalar(.82 + hash(x, z) * .25).toArray(colours, p * 3);
        surface[p * 4] = x * .65 + z * .76;
        surface[p * 4 + 1] = paved ? 1 : -.55;
        surface[p * 4 + 2] = beach ? 1 : 0;
        surface[p * 4 + 3] = bank;
        if (!i || !j || (level && j > inner && j <= outer && i > inner && i <= outer)) continue;
        const a = p - stride - 1, b = a + 1, c = p - 1;
        if (Math.max(y, points[a * 3 + 1], points[b * 3 + 1], points[c * 3 + 1]) < -.84) continue;
        indices.push(a, b, c, b, p, c);
      }
      if (!(j % 12)) yield;
    }
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new BufferAttribute(points, 3));
  mesh.setAttribute("color", new BufferAttribute(colours, 3));
  mesh.setAttribute("surf", new BufferAttribute(surface, 4));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

export function terrainMaterial(quality: Quality, shade?: GroundShade) {
  if (quality === "low") return sceneryMaterial();
  const material = new MeshLambertMaterial({ vertexColors: true });
  if (!shade) {
    const neutral = new DataTexture(new Uint8Array(4), 1, 1);
    neutral.needsUpdate = true;
    material.addEventListener("dispose", () => neutral.dispose());
    shade = { broad: neutral, contact: neutral, press() {}, dispose: () => neutral.dispose() };
  }
  return surfaceMaterial(material, "shore", shade);
}

/** Follow the actual contour on either side of the entrance. The foot,
 * overhangs, broken bedding planes and scrub line all meet at the same
 * columns. No wall crosses the water between the two capes. */
export function headlands(ground: Ground, quality: Quality) {
  const group = new Group(), { chart } = ground;
  const faces = [new MeshBuilder(), new MeshBuilder()];
  const material = quality === "high" ?
    surfaceMaterial(new MeshLambertMaterial({ vertexColors: true }), "rock") : sceneryMaterial();
  // Height fraction, distance into the bank and colour above each break.
  const beds = [
    [0, 0, 0x645749], [.055, .52, 0x947956], [.14, 1.9, 0x947863],
    [.18, 1.56, 0x76624f], [.2, 1.12, 0xb59674], [.39, 1.85, 0x967350],
    [.42, 2.22, 0x645449], [.445, 1.51, 0xbb9b77], [.63, 2.27, 0x9c8262],
    [.72, 2.4, 0x6c5946], [.748, 2.12, 0xb69674], [.9, 3.7, 0x92714d],
    [.97, 5.2, 0x88764f], [1, 8.9, 0x6c6941], [.93, 16.5, 0x665a48],
  ];
  const normal = new Vector3();
  for (const line of [chart.data.rings[0], chart.data.ocean]) {
    let previous: Vector3[] | undefined;
    for (let i = 2; i < line.length; i += 2) {
      const x0 = line[i - 2], z0 = line[i - 1], dx = line[i] - x0, dz = line[i + 1] - z0;
      if (!onHeads(x0, z0) || Math.hypot(dx, dz) > 500) { previous = undefined; continue; }
      const steps = Math.ceil(Math.hypot(dx, dz) / (quality === "high" ? 3.9 : 6.1));
      for (let j = 0; j < steps; j++) {
        const x = x0 + dx * j / steps, z = z0 + dz * j / steps;
        const nx = chart.distance(x - 5, z) - chart.distance(x + 5, z);
        const nz = chart.distance(x, z - 5) - chart.distance(x, z + 5);
        const len = Math.hypot(nx, nz);
        if (len < 5 || Math.abs(chart.distance(x, z)) > 4 || chart.landUse(x, z) === 4) {
          previous = undefined;
          continue;
        }
        const u = nx / len, v = nz / len;
        const top = ground.height(x + 14 * u, z + 14 * v);
        if (top < 5) { previous = undefined; continue; }
        const fracture = hash(x, z);
        const fold = .12 * Math.sin(x * .027 + z * .017) + .045 * Math.sin(x * .051 - z * .095);
        const column = beds.map(([f, back], k) => {
          const split = hash(x + k * 4, z - k);
          const y = k === 0 ? -1.5 : top * (f + f * (1 - f) * fold) + (split - .5) * Math.min(.55, top * .025);
          const d = back + 1.44 * (fracture - .35) + .66 * (split - .5);
          return new Vector3(x + u * d, y, -z - v * d);
        });
        if (previous) {
          const face = faces[z > 1100 ? 1 : 0];
          normal.set(-u, 0, v);
          for (let k = 1; k < beds.length; k++) {
            face.quad(previous[k - 1], previous[k], column[k], column[k - 1], beds[k - 1][2], normal);
          }
        }
        previous = column;
      }
    }
  }
  for (const [i, face] of faces.entries()) {
    const mesh = new Mesh(face.build(), material);
    mesh.name = i ? "North Head sandstone" : "South Head sandstone";
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}

export function distantWater(lighting: Lighting) {
  // Keep the colour at the sea horizon below that of the sky. Full
  // atmospheric fog on this grazing surface makes a luminous white seam.
  const material = new MeshBasicMaterial({ color: lighting.waterHorizon, transparent: true, depthWrite: false });
  material.onBeforeCompile = shader => {
    // Fade into the actual background over two screen pixels. A hard
    // polygon edge shimmers on low resolution and when the boat rolls.
    const ray = "varying vec3 vSeaRay;\n";
    shader.vertexShader = ray + shader.vertexShader.replace("#include <fog_vertex>", `
      #include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth = min(vFogDepth, 1460.0);
      #endif
      vSeaRay = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
    `);
    shader.fragmentShader = ray + shader.fragmentShader.replace("#include <opaque_fragment>", `
      float altitude = normalize(vSeaRay).y;
      float pixel = max(0.0001, fwidth(altitude));
      diffuseColor.a *= 1.0 - smoothstep(-1.2 * pixel, 1.2 * pixel, altitude);
      #include <opaque_fragment>
    `);
  };
  const geometry = new RingGeometry(900, 4600, 96, 4);
  const points = geometry.attributes.position;
  // Extend the mesh well above the fade, even at the lowest resolution.
  for (let i = 0; i < points.count; i++) {
    const radius = Math.hypot(points.getX(i), points.getY(i));
    points.setZ(i, 80 * curve(2200, 4600, radius));
  }
  const sheet = new Mesh(geometry, material);
  sheet.name = "far-water-harbour";
  sheet.rotation.x = -Math.PI / 2;
  return sheet;
}

/** Depth tint, lapping foam and wind-shadow texture. Samples are aligned
 * on the same 4 m grid at every re-centre so the shore doesn't swim. */
export function* buildMask(chart: HarbourChart, at: Point, from: number, sun: Vector3): Generator<void, ShoreMask> {
  const width = 192, cell = 4, distanceRange = 48;
  const west = at.x - width * cell / 2, south = at.z - width * cell / 2;
  const data = new Uint8Array(width * width * 4), dir = unit(from);
  const horizontal = Math.max(.01, Math.hypot(sun.x, sun.z));
  const sx = sun.x / horizontal, sz = -sun.z / horizontal, slope = Math.max(.12, sun.y / horizontal);
  const decks = CROSSINGS.map(span => ({ span, x: span.x - sx * span.height / slope, z: span.z - sz * span.height / slope }))
    .filter(({ span, x, z }) => Math.hypot(x - at.x, z - at.z) < .5 * span.length + width * cell * .75);
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const x = west + (i + .5) * cell, z = south + (j + .5) * cell;
      const depth = chart.distance(x, z);
      const k = 4 * (j * width + i);
      data[k] = Math.round(clamp(depth / distanceRange, 0, 1) * 255);
      data[k + 3] = chart.landUse(x, z) === 4 ? 0 : 255;
      if (depth <= 0) continue;
      // The boat's metre-scale shadow map cannot reach across the bay.
      // Project the deck in the sun's direction and trace a few samples
      // up the light ray to put the shaded side of a headland in the water.
      let shade = 0;
      for (const deck of decks) {
        const { c, s, length, width: beam, form } = deck.span;
        const dx = x - deck.x, dz = z - deck.z;
        const along = Math.abs(dx * s + dz * c);
        if (along > .5 * length || form === "bascule" && along < 15) continue;
        const across = Math.abs(dx * c - dz * s);
        shade = Math.max(shade, clamp(.5 + (.5 * beam - across) / 4, 0, 1));
      }
      for (let d = Math.max(3, depth); d * slope < 105 && d < 200 && shade < .91; d += 7 + d * .19) {
        const e = x + sx * d, n = z + sz * d;
        if (chart.distance(e, n) > -.5) continue;
        const trees = chart.landUse(e, n) === 2 ? 7 : 0;
        shade = Math.max(shade, .92 * clamp((chart.elevation(e, n) + trees - d * slope) / 9, 0, 1));
      }
      data[k + 2] = Math.round(shade * 255);
      for (let d = 8; d < 155; d += 12) {
        if (chart.distance(x + dir.x * d, z + dir.z * d) <= 0) {
          data[k + 1] = Math.round(225 * (1 - d / 155));
          break;
        }
      }
    }
    if (!(j % 10)) yield;
  }
  return { data, west, south, width, height: width, cell, distanceRange, channels: 4 };
}
