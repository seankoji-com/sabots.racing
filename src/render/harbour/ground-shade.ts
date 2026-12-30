import { DataTexture, InstancedMesh, LinearFilter, RedFormat, Vector3, type Group, type MeshLambertMaterial } from "three";
import type { Point } from "../../sim/math";
import type { Quality } from "../frame";

// A single-channel footprint under the nearest 384 m of shoreline. Positions
// come from the installed batches, including their actual scale and rotation.
// No per-object shadow draw or readback. The edge stays clear for clamp-to-edge.
const REACH = 192;
const DIMENSIONS: Record<string, [number, number, number]> = {
  // Half width, half depth, height in model metres.
  "foreshore-picnic-sails": [2.6, 2.1, 3],
  "foreshore-boat-racks": [3.6, .95, 1.38],
  "foreshore-boat-sheds": [3.65, 4.17, 3.25],
  "foreshore-slipways": [3.4, 4.1, 3.18],
  "foreshore-beach-chairs": [1.65, 1.65, 1.84],
  "foreshore-patrol-flags": [2, .63, 1.35],
  "foreshore-passengers": [1.03, .73, 1.15],
  "foreshore-dinghies": [1.85, .98, .57],
  "foreshore-rushes": [1.97, 1, .45],
  "foreshore-reef": [.74, .71, .56],
  "foreshore-houses": [.64, .64, .68],
};

export class GroundShadows {
  private readonly size: number;
  readonly frame = new Vector3(0, 0, 1 / (2 * REACH));
  readonly map: DataTexture;
  private live: Uint8Array;
  private spare: Uint8Array;

  constructor(quality: Quality) {
    const n = this.size = quality === "high" ? 768 : 384;
    this.live = new Uint8Array(n * n);
    this.map = new DataTexture(this.live, n, n, RedFormat);
    this.map.magFilter = this.map.minFilter = LinearFilter;
    this.spare = new Uint8Array(n * n);
  }

  apply(material: MeshLambertMaterial) {
    const base = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-harbour-ground";
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      shader.uniforms.footprints = { value: this.map };
      shader.uniforms.bankFrame = { value: this.frame };
      // Use chart positions before the group is moved to a different club.
      shader.vertexShader = "varying vec2 bankUv; uniform vec3 bankFrame;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", `#include <begin_vertex>
        bankUv = (vec2(position.x,-position.z) - bankFrame.xy) * bankFrame.z + .5;`);
      shader.fragmentShader = "varying vec2 bankUv; uniform sampler2D footprints;\n" + shader.fragmentShader.replace(
        "#include <lights_fragment_end>", `#include <lights_fragment_end>
        float shelter = texture2D(footprints, bankUv).r;
        reflectedLight.directDiffuse *= 1. - .9 * shelter;
        reflectedLight.indirectDiffuse *= 1. - .41 * shelter;`);
    };
    return material;
  }

  // Prepare into a spare buffer. A rescue or a venue change can abandon
  // this generator at any yield without changing the map being sampled.
  *prepare(at: Point, sun: Vector3, buildings: Group) {
    const n = this.size, density = n / (2 * REACH), pixels = this.spare;
    const scale = Math.max(.47, sun.y);
    const dx = -sun.x / scale, dz = sun.z / scale;
    pixels.fill(0);
    function stamp(x: number, z: number, w: number, d: number, c: number, s: number, ink: number) {
      const u = (x + REACH) * density - .5, v = (z + REACH) * density - .5;
      const rx = w * density, rz = d * density, r = Math.max(rx, rz);
      const last = Math.min(n - 2, u + r), top = Math.min(n - 2, v + r);
      for (let j = Math.max(1, Math.ceil(v - r)); j <= top; j++) {
        for (let i = Math.max(1, Math.ceil(u - r)); i <= last; i++) {
          const a = ((i - u) * c + (j - v) * s) / rx, b = ((j - v) * c - (i - u) * s) / rz;
          const falloff = 1 - a * a - b * b;
          if (falloff <= 0) continue;
          const k = j * n + i;
          pixels[k] = Math.max(pixels[k], ink * Math.min(1, 1.62 * falloff));
        }
      }
    }
    for (const m of buildings.children) {
      if (!(m instanceof InstancedMesh)) continue;
      const tree = m.name === "foreshore-trees", shape = DIMENSIONS[m.name];
      if (!tree && !shape) continue;
      const matrices = m.instanceMatrix.array;
      for (let k = 0, painted = 0; k < m.count * 16; k += 16) {
        if (k && (!(k % 16384) || painted >= 12)) { painted = 0; yield; }
        const x = matrices[k + 12] - at.x, z = -matrices[k + 14] - at.z;
        if (Math.abs(x) > REACH + 16 || Math.abs(z) > REACH + 16) continue;
        const span = Math.hypot(matrices[k], matrices[k + 2]);
        const c = matrices[k] / span, s = -matrices[k + 2] / span;
        const w = Math.max(.7, span * (tree ? .48 : shape[0]));
        const d = tree ? w : Math.max(.7, Math.hypot(matrices[k + 8], matrices[k + 10]) * shape[1]);
        const h = Math.min(12, matrices[k + 5] * (tree ? .55 : shape[2]));
        stamp(x, z, w, d, c, s, tree ? 172 : 204);
        stamp(x + h * dx, z + h * dz, w, d, c, s, tree ? 186 : 164);
        painted++;
      }
    }
  }

  install(at: Point) {
    [this.live, this.spare] = [this.spare, this.live];
    this.map.image.data = this.live;
    this.map.needsUpdate = true;
    this.frame.set(at.x, at.z, this.frame.z);
  }
}
