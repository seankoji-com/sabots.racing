import { expect, it, vi } from "vitest";
import { loadSwordDecal, paintHullLivery } from "../src/render/sabot/livery";
import { FLEET } from "../src/sim/fleet";

it("paints the decoded Adventure Time artwork at its original aspect ratio on both sides", async () => {
  const decode = vi.fn(async () => {});
  class Decal {
    naturalWidth = 642;
    naturalHeight = 311;
    decode = decode;
  }
  vi.stubGlobal("Image", Decal);
  try {
    await Promise.all([loadSwordDecal(), loadSwordDecal()]);
    expect(decode).toHaveBeenCalledTimes(1);
    const drawImage = vi.fn();
    const ctx = new Proxy({ drawImage, createLinearGradient: () => ({ addColorStop() {} }) }, {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    }) as unknown as CanvasRenderingContext2D;
    paintHullLivery(ctx, FLEET.find(boat => boat.name === "Adventure Time")!);
    expect(drawImage).toHaveBeenCalledTimes(2);
    for (const [image, , , width, height] of drawImage.mock.calls) {
      expect(image.src).toContain("adventure-time.png");
      expect(width / height).toBeCloseTo(642 / 311);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
