import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadingScreenDrawn } from "../src/loading-screen";

describe("iPad loading screen", () => {
  let spoken: string[];
  let frames: (() => void)[];
  beforeEach(() => {
    vi.useFakeTimers();
    spoken = [];
    frames = [];
    vi.stubGlobal("document", {
      querySelector: () => ({ set textContent(text: string) { spoken.push(text); } }),
      fonts: { load: () => Promise.reject(new Error("no font")) },
    });
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => frames.push(draw));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lets the game start only after a whole frame, and speaks once", async () => {
    let started = false;
    void loadingScreenDrawn().then(() => { started = true; });
    for (let frame = 0; frame < 2; frame++) {
      await vi.advanceTimersByTimeAsync(16);
      expect(started).toBe(false);
      frames.shift()!();
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toBe(true);
    expect(spoken).toEqual(["Getting the boat ready…"]);
  });

  it("starts the game anyway when no frame is ever drawn", async () => {
    let started = false;
    void loadingScreenDrawn().then(() => { started = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(started).toBe(true);
  });

  it("keeps the launch picture under the 25 MB that iPadOS allows", () => {
    const folder = "ios/App/App/Assets.xcassets/Splash.imageset/";
    const { images } = JSON.parse(readFileSync(folder + "Contents.json", "utf8")) as { images: { filename: string }[] };
    expect(images).toHaveLength(1);
    const png = readFileSync(folder + images[0].filename);
    expect(png.readUInt32BE(16) * png.readUInt32BE(20) * 4).toBeLessThan(25_000_000);
  });
});
