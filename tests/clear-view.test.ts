// Looking past the player's own sail: which way is ahead, and that both players thin the cloth alike.
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CLEAR_AHEAD, CLEAR_WITHIN, ClearView, THINNED, WHOLE_BEYOND } from "../src/render/clear-view";

/** Degrees between where the view is clear and a compass heading. */
const off = ({ ahead }: ClearView, heading: number) => {
  // The scene's −z is north.
  const angle = Math.atan2(ahead.x, -ahead.y) * 180 / Math.PI - heading;
  return Math.abs(((angle + 540) % 360) - 180);
};
const boat = { x: 40, z: -25, heading: 70 };
/** A lens the chase camera's distance behind a boat, looking the way she heads turned by `turned`. */
function lensBehind({ x, z, heading }: typeof boat, turned = 0) {
  const way = (heading + turned) * Math.PI / 180;
  return new Vector3(x - 8 * Math.sin(way), 3, -(z - 8 * Math.cos(way)));
}

describe("looking past the sail", () => {
  it("is clear over the bow, whichever way she heads", () => {
    for (const heading of [0, 70, 180, 305]) {
      const view = new ClearView(), her = { ...boat, heading };
      view.update(lensBehind(her), her, 0, 0, true);
      expect(off(view, heading)).toBeLessThan(0.01);
      expect(view.ahead.length()).toBeCloseTo(1);
    }
  });

  it("points at the water ahead of the boat, not of a lens standing to one side", () => {
    const view = new ClearView(), lens = lensBehind({ ...boat, heading: 0 });
    lens.x += 1.1;
    view.update(lens, { ...boat, heading: 0 }, 0, 0, true);
    expect(view.ahead.x).toBeLessThan(0);
    expect(off(view, 0)).toBeGreaterThan(0.5);
    expect(off(view, 0)).toBeLessThan(1.5);
  });

  it("turns with a look to one side", () => {
    const view = new ClearView();
    view.update(lensBehind(boat, -90), boat, -90, 0, true);
    expect(off(view, 340)).toBeLessThan(0.01);
  });

  it("closes and opens smoothly, and at once when the boat is put somewhere else", () => {
    const view = new ClearView(), lens = lensBehind(boat);
    view.update(lens, null, 0, 0, true);
    expect(view.ahead.length()).toBe(0);
    view.update(lens, boat, 0, 1 / 60, false);
    expect(view.ahead.length()).toBeGreaterThan(0);
    expect(view.ahead.length()).toBeLessThan(0.2);
    for (let i = 0; i < 90; i++) view.update(lens, boat, 0, 1 / 60, false);
    expect(view.ahead.length()).toBeCloseTo(1);
    view.update(lens, null, 0, 1 / 60, false);
    expect(view.ahead.length()).toBeGreaterThan(0.8);
    expect(off(view, 70), "it closes where it was").toBeLessThan(0.01);
    view.update(lens, null, 0, 1 / 60, true);
    expect(view.ahead.length()).toBe(0);
  });

  it("leaves some of the cloth, and is the same in Unity", () => {
    expect(THINNED).toBeGreaterThan(0.4);
    expect(THINNED).toBeLessThan(0.8);
    expect(CLEAR_AHEAD).toContain(`${THINNED} * length(clearAhead)`);
    const [, thinned, within, beyond] = readFileSync("unity/Assets/Shaders/Sail.shader", "utf8")
      .match(/float thin = ([\d.]+) \* length\(_Ahead\.xy\) \* \(1-smoothstep\(([\d.]+),([\d.]+),aside\)\);/)!;
    expect([thinned, within, beyond].map(Number)).toEqual([THINNED, CLEAR_WITHIN, WHOLE_BEYOND]);
  });
});
