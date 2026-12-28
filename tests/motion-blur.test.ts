import { expect, test } from "vitest";
import { blurChoice, shutterTravel } from "../src/render/motion-blur";

test("motion blur is opt-in on touch and Low, and a stored choice wins", () => {
  expect(blurChoice(null, "high", 0)).toBe(true);
  expect(blurChoice(null, "low", 0)).toBe(false);
  expect(blurChoice(null, "high", 5)).toBe(false);
  expect(blurChoice("bad", "low", 5)).toBe(false);
  expect(blurChoice("1", "low", 5)).toBe(true);
  expect(blurChoice("0", "high", 0)).toBe(false);
});

test("blur fades out during a tack, caps at speed and obeys reduced motion", () => {
  expect(shutterTravel(1.2, true, false)).toBe(0);
  expect(shutterTravel(2.5, true, false)).toBeGreaterThan(shutterTravel(2, true, false));
  expect(shutterTravel(10, true, false)).toBeCloseTo(3.6 / 28);
  expect(shutterTravel(3, true, true)).toBe(0);
  expect(shutterTravel(3, false, false)).toBe(0);
});
