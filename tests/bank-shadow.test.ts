import {
  BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { shadeBanks } from "../src/render/environment/bank-shadow";

describe("riverbank shadow map", () => {
  function testRenderer() {
    const gl = { isContextLost: vi.fn(() => false) };
    return {
      domElement: new EventTarget(), getContext: () => gl,
      shadowMap: { needsUpdate: true }, getRenderTarget: vi.fn(),
      setRenderTarget: vi.fn(), clear: vi.fn(), render: vi.fn(),
    };
  }

  it("updates from a new bearing without detaching the houses or drawing every frame", () => {
    const house = new Mesh(new BufferGeometry(), new MeshLambertMaterial());
    const bank = new Mesh();
    bank.add(house);
    const renderer = testRenderer();
    const sun = new Vector3(0, .8, .6);
    const redraw = shadeBanks(renderer as unknown as WebGLRenderer, sun, [house], []);
    sun.x += .001;
    redraw();
    expect(renderer.render).toHaveBeenCalledTimes(1);
    sun.set(-.8, .6, 0);
    redraw();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(house.parent).toBe(bank);
    expect(bank.children).toEqual([house]);
  });

  it("repaints once after each graphics reset, even with a fixed sun", () => {
    const ground = new Mesh(new BufferGeometry(), new MeshLambertMaterial());
    ground.material.name = "ground";
    const renderer = testRenderer();
    const remove = vi.spyOn(renderer.domElement, "removeEventListener");
    const redraw = shadeBanks(renderer as unknown as WebGLRenderer, new Vector3(0, .8, .6), [], [ground]);
    for (let restored = 1; restored <= 2; restored++) {
      renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));
      redraw();
      redraw();
      expect(renderer.render).toHaveBeenCalledTimes(1 + restored);
    }
    ground.material.dispose();
    expect(remove).toHaveBeenCalledWith("webglcontextrestored", expect.any(Function));
  });

  it("does not remember a shadow drawn while the context was lost", () => {
    const renderer = testRenderer();
    renderer.getContext().isContextLost.mockReturnValue(true);
    const redraw = shadeBanks(renderer as unknown as WebGLRenderer, new Vector3(0, .8, .6), [], []);
    expect(renderer.render).not.toHaveBeenCalled();
    renderer.getContext().isContextLost.mockReturnValue(false);
    redraw();
    expect(renderer.render).toHaveBeenCalledTimes(1);
  });

  for (const failure of [true, false]) {
    it("restores the scene and releases the shadow map " + (failure ? "on a failed draw" : "with the terrain"), () => {
      const wall = new MeshLambertMaterial();
      const house = new Mesh(new BufferGeometry(), wall);
      const ground = new Mesh(new BufferGeometry(), new MeshLambertMaterial());
      ground.material.name = "ground";
      const twig = new Mesh(new BufferGeometry().setAttribute("corner", new BufferAttribute(new Float32Array(3), 3)), wall);
      const release = vi.fn();
      const initial = new WebGLRenderTarget();
      let target = initial;
      const renderer = {
        ...testRenderer(),
        getRenderTarget: () => target,
        setRenderTarget(next: WebGLRenderTarget) { target = next; },
        render() {
          expect(target).not.toBe(initial);
          expect(house.material).not.toBe(wall);
          expect(twig.visible).toBe(false);
          target.addEventListener("dispose", release);
          if (failure) throw Error("draw failed");
        },
      };
      const remove = vi.spyOn(renderer.domElement, "removeEventListener");
      const bake = () => shadeBanks(renderer as unknown as WebGLRenderer, new Vector3(0, .8, .6), [house, twig], [ground]);
      if (failure) expect(bake).toThrow("draw failed");
      else bake();
      expect(target).toBe(initial);
      expect(renderer.shadowMap.needsUpdate).toBe(true);
      expect(house.material).toBe(wall);
      expect(house.parent).toBeNull();
      expect(twig.visible).toBe(true);
      expect(release).toHaveBeenCalledTimes(failure ? 1 : 0);
      ground.material.dispose();
      expect(release).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith("webglcontextrestored", expect.any(Function));
    });
  }
});
