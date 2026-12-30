import { Box3, Color, InstancedMesh, Sphere, Vector3, type BufferGeometry, type Frustum, type Group, type Material } from "three";
import type { Point } from "../../sim/math";

// Reuse the staging area on the next trip through the neighbourhood. Only
// upright transforms are needed. Pack each matrix once, into its final sector.
const STRIDE = 10;
const ink = new Color();
const palette = new Map<number, Color>();
const check = new Box3();

/** Wedges of a district are much taller or wider than they are deep.
 * The renderer's sphere alone frequently admits the bank behind us. */
export function cullDistrict(group: Group, frustum: Frustum, shift: Vector3) {
  for (const mesh of group.children) if (mesh instanceof InstancedMesh && mesh.boundingBox) {
    mesh.visible = frustum.intersectsBox(check.copy(mesh.boundingBox).translate(shift));
  }
}

export class Batch {
  private records = new Float32Array(STRIDE * 128);
  private count = 0;

  constructor(private geometry: BufferGeometry, private material: Material, private name: string, private reflect = true,
    private order = 0) {}

  put(x: number, y: number, z: number, w: number, h: number, d: number, angle: number, tone: number, gain = 1) {
    const i = this.count++ * STRIDE;
    if (i === this.records.length) {
      const next = new Float32Array(i * 2);
      next.set(this.records);
      this.records = next;
    }
    const r = this.records;
    r[i] = x; r[i + 1] = y; r[i + 2] = z;
    r[i + 3] = w; r[i + 4] = h; r[i + 5] = d; r[i + 6] = angle;
    let colour = palette.get(tone);
    if (!colour) { colour = new Color(tone); palette.set(tone, colour); }
    r[i + 7] = colour.r * gain; r[i + 8] = colour.g * gain; r[i + 9] = colour.b * gain;
  }

  reset() { this.count = 0; }

  *finish(group: Group, at?: Point) {
    if (!this.count) return;
    // Only split large batches. A single sphere around the whole harbour
    // submits the houses behind the camera to both passes.
    const vertices = this.geometry.index?.count ?? this.geometry.attributes.position.count;
    const split = at && this.count * vertices > 70000;
    const parts = Array.from({ length: split ? 9 : 1 }, (): number[] => []);
    const r = this.records;
    if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
    const { center, radius } = this.geometry.boundingSphere!;
    for (let i = 0; i < this.count * STRIDE; i += STRIDE) {
      let part = 0;
      if (split) {
        const x = r[i] - at.x, z = r[i + 2] - at.z;
        if (x * x + z * z > 170 ** 2) part = 1 + (Math.floor(Math.atan2(x, z) * (4 / Math.PI)) & 7);
      }
      parts[part].push(i);
    }
    for (const indices of parts) {
      if (!indices.length) continue;
      const mesh = new InstancedMesh(this.geometry, this.material, indices.length);
      mesh.setColorAt(0, ink);
      const m = mesh.instanceMatrix.array, colours = mesh.instanceColor!.array;
      let west = Infinity, bottom = Infinity, front = Infinity, east = -Infinity, top = -Infinity, back = -Infinity;
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j], k = j * 16;
        const c = Math.cos(r[i + 6]), s = Math.sin(r[i + 6]);
        m[k] = c * r[i + 3]; m[k + 2] = -s * r[i + 3];
        m[k + 5] = r[i + 4];
        m[k + 8] = s * r[i + 5]; m[k + 10] = c * r[i + 5];
        m[k + 12] = r[i]; m[k + 13] = r[i + 1]; m[k + 14] = -r[i + 2];
        colours[j * 3] = r[i + 7]; colours[j * 3 + 1] = r[i + 8]; colours[j * 3 + 2] = r[i + 9];
        // Accumulate bounds while the transform is hot. Avoid walking
        // thousands of matrices a second time at the end of a build.
        const x = r[i] + center.x * m[k] + center.z * m[k + 8], y = r[i + 1] + center.y * m[k + 5];
        const z = -r[i + 2] + center.x * m[k + 2] + center.z * m[k + 10];
        const extent = radius * Math.max(r[i + 3], r[i + 4], r[i + 5]);
        west = Math.min(west, x - extent); east = Math.max(east, x + extent);
        bottom = Math.min(bottom, y - extent); top = Math.max(top, y + extent);
        front = Math.min(front, z - extent); back = Math.max(back, z + extent);
        if (j && !(j % 2048)) yield;
      }
      mesh.name = "foreshore-" + this.name;
      mesh.userData.noReflect = !this.reflect;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = this.order;
      mesh.boundingSphere = new Sphere(new Vector3((west + east) / 2, (bottom + top) / 2, (front + back) / 2),
        Math.hypot(east - west, top - bottom, back - front) / 2);
      // The water camera looks up from below. Include reflected heights
      // in the same bounds, so culling cannot cut a silhouette in half.
      const height = Math.max(Math.abs(bottom), Math.abs(top));
      mesh.boundingBox = new Box3(new Vector3(west, -height, front), new Vector3(east, height, back));
      group.add(mesh);
      yield;
    }
    this.reset();
  }
}
