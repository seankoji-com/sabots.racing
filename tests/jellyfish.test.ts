import { EqualStencilFunc, GreaterDepth, InstancedMesh, Matrix4, type MeshBasicMaterial, Scene, Vector3 } from "three";
import { expect, it } from "vitest";
import { WATER_STENCIL } from "../src/render/frame";
import { jellyfish } from "../src/render/jellyfish";

it("draws the bells only behind the water, without overwriting the cockpit mask", () => {
  const scene = new Scene(), drift = jellyfish(scene);
  const boat = { x: 0, z: 0 };
  drift(0, () => 0, true, boat);
  expect(scene.children).toHaveLength(1);
  const bells = scene.children[0] as InstancedMesh;
  expect(bells.count).toBeGreaterThan(0);
  const m = bells.material as MeshBasicMaterial;
  expect(m).toMatchObject({
    transparent: true, depthFunc: GreaterDepth, depthWrite: false, stencilWrite: true,
    stencilFunc: EqualStencilFunc, stencilRef: WATER_STENCIL, stencilFuncMask: WATER_STENCIL, stencilWriteMask: 0,
  });
  const colours = bells.geometry.getAttribute("color");
  expect(colours.itemSize).toBe(4);
  let opaque = 0, clear = 1;
  for (let i = 0; i < colours.count; i++) {
    clear = Math.min(clear, colours.getW(i));
    opaque = Math.max(opaque, colours.getW(i));
  }
  expect(clear).toBe(0);
  expect(opaque).toBeGreaterThan(.2);
  expect(opaque).toBeLessThan(.5);
  drift(0, () => 0, false, boat);
  expect(bells.visible).toBe(false);
  drift(0, () => 0, true, { x: 1000, z: 1000 });
  expect(bells.count).toBe(0);
});

it("keeps the top of each pulsing bell below its own patch of moving water", () => {
  const scene = new Scene(), drift = jellyfish(scene);
  const bells = scene.children[0] as InstancedMesh;
  const position = bells.geometry.getAttribute("position");
  const at = new Matrix4(), p = new Vector3();
  const wave = (x: number, z: number, t: number) => .13 * Math.sin(x + .7 * z + t);
  let closest = Infinity, count = 0;
  for (let i = 0; i < 12; i++) {
    const t = i / 5;
    drift(t, wave, true, { x: 0, z: 0 });
    for (let j = 0; j < bells.count; j++) {
      bells.getMatrixAt(j, at);
      for (let k = 0; k < position.count; k++) {
        p.fromBufferAttribute(position, k).applyMatrix4(at);
        closest = Math.min(closest, wave(p.x, -p.z, t) - p.y);
      }
      count++;
    }
  }
  expect(count).toBeGreaterThan(12);
  expect(closest).toBeGreaterThan(.04);
  expect(closest).toBeLessThan(.12);
});
