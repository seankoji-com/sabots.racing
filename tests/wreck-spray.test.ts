import { Camera, Points, Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpray } from "../src/render/spray";

afterEach(() => vi.unstubAllGlobals());

describe.each(["low", "high"] as const)("wreck spray on %s", quality => {
  it("arcs above the local water, repeats on a replay seek and shares the existing particle budget", () => {
    vi.stubGlobal("window", { innerHeight: 640 });
    const scene = new Scene();
    const spray = createSpray(scene, quality, () => .42, () => 1);
    const frame = { time: 83, dt: 0, wind: { speed: 0, from: 0 }, boats: [], camera: new Camera() };
    const mesh = scene.getObjectByName("spray") as Points;
    const { geometry } = mesh;
    const position = geometry.getAttribute("position");
    const at = (age: number) => {
      spray.update(frame);
      spray.splash(17, 23, age, 1, { x: 1, z: 0 });
      return position.array.slice(0, geometry.drawRange.count * 3);
    };
    expect(at(-.01)).toHaveLength(0);
    const peak = at(.55);
    expect(peak.length).toBeGreaterThan(180);
    const heights = peak.filter((_, i) => i % 3 === 1);
    expect(Math.max(...heights)).toBeGreaterThan(2);
    expect(Math.min(...heights)).toBeGreaterThan(.42);
    expect(peak.filter((_, i) => i % 3 === 2).every(z => Math.abs(z + 23) < 4)).toBe(true);
    expect(at(1.7)).toHaveLength(0);
    expect(at(.55)).toEqual(peak);
    for (let i = 0; i < 6; i++) spray.splash(17, 23, .3, 1);
    expect(geometry.drawRange.count).toBe(quality === "high" ? 900 : 240);
    expect(scene.children).toEqual([mesh]);
    spray.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
