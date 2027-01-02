import { describe, expect, it, vi } from "vitest";
import { bindSwipeGlance, swipeAngle } from "../src/swipe-glance";

describe("swiping to look round", () => {
  it("drops the old finger anchor when the screen rotates", () => {
    const water = Object.assign(new EventTarget(), { clientWidth: 390, setPointerCapture() {} });
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", Object.assign(new EventTarget(), { elementFromPoint: () => water }));
    const look = vi.fn();
    const touch = (type: string, clientX: number) => water.dispatchEvent(Object.assign(new Event(type),
      { pointerType: "touch", pointerId: 1, clientX, clientY: 200 }));
    try {
      bindSwipeGlance(water as unknown as HTMLElement, look, () => true);
      touch("pointerdown", 100);
      touch("pointermove", 220);
      expect(look).toHaveBeenLastCalledWith(swipeAngle(120, 390));
      window.dispatchEvent(new Event("resize"));
      touch("pointermove", 310);
      expect(look).toHaveBeenLastCalledWith(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("ignores a tap and a resting thumb", () => {
    expect(swipeAngle(0, 1180)).toBeCloseTo(0);
    expect(swipeAngle(12, 1180)).toBeCloseTo(0);
    expect(swipeAngle(-12, 1180)).toBeCloseTo(0);
  });

  it("looks the way the finger goes, further for a longer swipe", () => {
    expect(swipeAngle(-100, 1180)).toBeLessThan(0);
    expect(swipeAngle(100, 1180)).toBeGreaterThan(0);
    expect(swipeAngle(200, 1180)).toBeGreaterThan(swipeAngle(100, 1180));
    expect(swipeAngle(-248, 1180)).toBeCloseTo(-90);
  });

  it("stops looking back over the quarter, on a small screen and a large one", () => {
    expect(swipeAngle(2000, 1180)).toBe(120);
    expect(swipeAngle(-390, 390)).toBe(-120);
  });
});
