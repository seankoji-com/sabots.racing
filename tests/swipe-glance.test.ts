import { describe, expect, it } from "vitest";
import { swipeAngle } from "../src/swipe-glance";

describe("swiping to look round", () => {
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
