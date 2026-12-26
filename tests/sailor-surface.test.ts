import { describe, expect, it } from "vitest";
import { Bone, type BufferGeometry, Ray, Skeleton, SkinnedMesh, Triangle, Vector3 } from "three";
import { closeSurface } from "../src/render/sabot/sailor-surface";
import { fitShades } from "../src/render/sabot/shades";
import { fittedSkin } from "./helpers/sailor-harness";

// A split seen by one triangle but not its neighbour would leave a crack
// when the cheek turns. Interior edges cancel in opposite directions.
function boundary(mesh: BufferGeometry) {
  const corners = mesh.index!;
  const open = new Map<number, number>();
  for (let i = 0; i < corners.count; i += 3) for (let j = 0; j < 3; j++) {
    const a = corners.getX(i + j), b = corners.getX(i + (j + 1) % 3);
    const pair = Math.min(a, b) * 65536 + Math.max(a, b);
    const count = (open.get(pair) ?? 0) + Math.sign(a - b);
    if (count === 0) open.delete(pair);
    else open.set(pair, count);
  }
  return open;
}

describe("the close view of the skipper", () => {
  const fine = closeSurface(fittedSkin);
  it("shares every new edge and keeps the original boundaries", () => {
    expect(fine.index!.count).toBeGreaterThan(fittedSkin.index!.count);
    expect(boundary(fine)).toEqual(boundary(fittedSkin));
  });
  it("keeps the new points skinned and on the original atlas", () => {
    const { position, skinWeight, normal } = fine.attributes;
    expect(position.count).toBeLessThan(65536);
    for (const attr of Object.values(fine.attributes)) {
      expect(attr.count).toBe(position.count);
      expect(attr.array.every(Number.isFinite)).toBe(true);
    }
    let worst = 0;
    for (let i = fittedSkin.attributes.position.count; i < position.count; i++) {
      const total = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
      const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      worst = Math.max(worst, Math.abs(total - 1), Math.abs(n - 1));
    }
    expect(worst).toBeLessThan(.00001);
  });

  it("joins the peak to the crown all the way across the cap", () => {
    // Separate UV islands in art/sailor/layout.py. The first row of the peak
    // meets the last row of the crown, even though the normals differ.
    for (const mesh of [fittedSkin, fine]) {
      const { uv, position } = mesh.attributes;
      const rim = new Set<string>(), peak: string[] = [];
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i) * 1024, v = uv.getY(i) * 1024;
        if (v !== 72.5 && v !== 275.5) continue;
        const key = [position.getX(i), position.getY(i), position.getZ(i)].join(",");
        if (v === 275.5 && u >= 812) rim.add(key);
        if (v === 72.5 && u >= 916) peak.push(key);
      }
      expect(peak.length).toBeGreaterThan(2);
      for (const point of peak) expect(rim.has(point)).toBe(true);
    }
  });

  it("rests the nosepiece on both sides of the nose and fits the arms below the peak", () => {
    const head = Object.assign(new Bone(), { name: "head" });
    const body = new SkinnedMesh();
    body.bind(new Skeleton([head]));
    const { position, surface } = fitShades(body)!.geometry.attributes;
    const ray = new Ray(), hit = new Vector3(), point = new Vector3();
    // The cap, glasses and bridge of the nose all turn with the head.
    // Compare the actual surfaces together in the sailor's bind pose.
    for (const mesh of [fittedSkin, fine]) {
      const peak: Triangle[] = [], nose: Triangle[] = [];
      const vertex = (k: number) => new Vector3().fromBufferAttribute(mesh.attributes.position, mesh.index!.getX(k));
      for (let k = 0; k < mesh.index!.count; k += 3) {
        const a = vertex(k);
        if (a.z < .098 || a.y < 1.27 || a.y > 1.36) continue;
        if (a.y > 1.305 && Math.abs(a.x) > .046) peak.push(new Triangle(a, vertex(k + 1), vertex(k + 2)));
        if (a.z > .135 && Math.abs(a.x) < .026) nose.push(new Triangle(a, vertex(k + 1), vertex(k + 2)));
      }
      let clearance = Infinity;
      const contact = [Infinity, Infinity];
      for (let i = 0; i < position.count; i++) {
        const p = point.fromBufferAttribute(position, i);
        if (Math.abs(p.x) > .061 && p.z > .103 && p.y > 1.303) {
          ray.direction.set(0, -1, 0);
          ray.origin.copy(p).setY(1.4);
          for (const { a, b, c } of peak) {
            if (ray.intersectTriangle(a, b, c, false, hit)) clearance = Math.min(clearance, hit.y - p.y);
          }
        } else if (surface.getX(i) === 2 && Math.abs(p.x) > .006 && p.z > .135) {
          const side = Number(p.x > 0);
          ray.direction.set(0, 0, -1);
          ray.origin.copy(p).setZ(.165);
          for (const { a, b, c } of nose) {
            if (ray.intersectTriangle(a, b, c, false, hit)) contact[side] = Math.min(contact[side], p.z - hit.z);
          }
        }
      }
      expect(clearance).toBeGreaterThan(0);
      expect(clearance).toBeLessThan(.01);
      for (const gap of contact) {
        expect(gap).toBeLessThan(.0005);
        expect(gap).toBeGreaterThan(-.0006);
      }
    }
  });
});
