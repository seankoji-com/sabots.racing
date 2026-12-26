import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { closeSurface } from "../src/render/sabot/sailor-surface";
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
});
