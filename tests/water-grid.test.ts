import { Box3, Frustum, Matrix4, PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { createWaterGrid, gridStep } from "../src/render/water/surface";

describe.each(["high", "low"] as const)("visible water on %s", quality => {
  it("skips the sea behind the helm without opening gaps on a turn or a grid crossing", () => {
    const grid = createWaterGrid(quality);
    const index = grid.index!.array;
    const width = Math.sqrt(grid.getAttribute("position").count), half = (width - 1) / 2;
    const step = gridStep(quality);
    const visible = new Uint8Array(width * width);
    const view = new Frustum(), cell = new Box3();
    const samples = (eye: number) => Array.from({ length: width }, (_, i) => {
      // The lattice in waterGridGLSL snaps before the outer quads widen.
      const base = (Math.floor(eye / step + .5) + i - half) * step;
      const u = Math.min(1, Math.max(-1, (base - eye) / 20));
      return base + 7 * u ** 9 + 1173 * u ** 65;
    });
    for (const [angle, elevation, aspect] of [
      [0, 2, 16 / 9], [44, 1, .7], [89.9, 3, 2], [90.1, 3, 2], [135, 2, 1],
      [180, 2, 16 / 9], [249, 6, 1.25], [295, 200, 1.8],
    ]) {
      const camera = new PerspectiveCamera(58, aspect, .03, 3600);
      const a = angle * Math.PI / 180;
      const x = (9231.5 + Math.sin(a) * .01) * step, z = (-6432.5 + Math.cos(a) * .01) * step;
      camera.position.set(x, elevation, z);
      camera.lookAt(x + 10 * Math.sin(a), 0, z - 10 * Math.cos(a));
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const turn = grid.select(camera);
      const { start, count } = grid.drawRange;
      if (angle % 180 === 0) expect(count).toBeLessThan(index.length * .7);
      visible.fill(0);
      for (let k = start; k < start + count; k += 6) {
        const first = turn === 1 ? index[k] : width * width - 1 - index[k + 5];
        visible[first] = 1;
      }
      const xs = samples(x), zs = samples(z);
      let missing = 0;
      for (let r = 0; r < width - 1; r++) for (let c = 0; c < width - 1; c++) {
        if (visible[r * width + c]) continue;
        cell.min.set(xs[c] - .3, -2, zs[r] - .3);
        cell.max.set(xs[c + 1] + .3, 2, zs[r + 1] + .3);
        if (view.intersectsBox(cell)) missing++;
      }
      expect(missing, `visible wave cells dropped at ${angle}°`).toBe(0);
      expect(grid.select(camera, 10)).toBe(1);
      expect(grid.drawRange).toEqual({ start: 0, count: index.length });
    }
    grid.dispose();
  });
});
