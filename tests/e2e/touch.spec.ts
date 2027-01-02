import { onNormal, startRiver } from "./start";
// The touch tiller and mainsheet drive the same sim inputs as the keyboard, with several fingers at once.
import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true });

test("rotating with both thumbs down releases the controls until a new grab", async ({ page }) => {
  await onNormal(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?touch=1&quality=low");
  await startRiver(page);
  const points = await page.evaluate(() => ["tiller", "rope"].map((id, i) => {
    const box = document.getElementById(id)!.getBoundingClientRect();
    return { id: i + 1, x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points });
  await expect(page.locator(".helm-touch.active")).toHaveCount(2);
  points[0].x -= 50;
  points[1].y -= 60;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points });
  await expect.poll(() => page.evaluate(() => window.__tomtom.state().boat.steer)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".helm-touch.active")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => {
    const state = window.__tomtom.state();
    return [state.boat.steer, state.held.size];
  })).toEqual([0, 0]);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("letting go centres the tiller with a second finger still on the arc", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await startRiver(page);
  const box = (await page.locator("#tiller").boundingBox())!;
  const grip = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const over = { ...grip, x: grip.x - 100 };
  const rest = { ...grip, id: 2, x: grip.x + 25 };
  const cdp = await page.context().newCDPSession(page);
  const steer = () => page.evaluate(() => window.__tomtom.state().boat.steer);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [grip] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [over] });
  await expect.poll(steer).toBeGreaterThan(0.8);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [over, rest] });
  // CDP takes the finger that lifts, not the one still touching the screen.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [over] });
  await expect.poll(steer).toBe(0);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...rest, x: grip.x }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  expect(await steer()).toBe(0);
});

test("drag the tiller and the rope together, and the tiller springs back when let go", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await onNormal(page);
  await page.goto("/?touch=1");
  await startRiver(page);
  await page.waitForFunction(() => window.__tomtom?.frames() > 10);
  await expect(page.locator("#tiller")).toBeVisible();
  await expect(page.locator("#rope")).toBeVisible();
  await expect(page.locator("#pads-weight")).toBeHidden();
  // The helm responds before the horn.
  await page.waitForFunction(() => window.__tomtom.state().tick > 10, undefined, { timeout: 10_000 });

  const center = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const tiller = await center("#tiller");
  const rope = await center("#rope");
  const sheet = await page.evaluate(() => window.__tomtom.state().boat.sheet);
  const tailBefore = (await page.locator("#rope .rope-tail").boundingBox())!.height;

  // Two fingers: push the tiller left (a real tiller: the boat turns right) and push the rope up to ease, together.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...tiller, id: 1 }, { ...rope, id: 2 }] });
  for (let step = 1; step <= 6; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: tiller.x - step * 12, y: tiller.y, id: 1 }, { x: rope.x, y: rope.y - step * 8, id: 2 }],
    });
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(700);
  const held = await page.evaluate(() => {
    const state = window.__tomtom.state();
    return { steer: state.boat.steer, sheet: state.boat.sheet };
  });
  const grip = (await page.locator("#tiller .tiller-grip").boundingBox())!;
  const tailHeld = (await page.locator("#rope .rope-tail").boundingBox())!.height;
  await page.screenshot({ path: ".artifacts/screens/touch-helm.png" });
  // A slow lift leaves the rope cleated; the tiller swings back to the middle.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForFunction(() => {
    const state = window.__tomtom.state();
    return state.boat.steer === 0 && state.held.size === 0;
  });
  const released = await page.evaluate(() => {
    const state = window.__tomtom.state();
    return { steer: state.boat.steer, sheet: state.boat.sheet, held: [...state.held] };
  });

  expect(held.steer).toBeGreaterThan(0.3); // tiller to port, rudder to starboard
  expect(grip.x + grip.width / 2).toBeLessThan(tiller.x - 10); // and the drawn tiller went left with the thumb
  expect(held.sheet).toBeGreaterThan(sheet + 0.05);
  expect(tailHeld).toBeLessThan(tailBefore - 5); // eased: less rope in the boat
  expect(released.steer).toBe(0);
  expect(released.sheet).toBeCloseTo(held.sheet, 1);
  expect(released.held).toEqual([]);

  // Phone width: the tiller and rope stay on screen and clear of each other, the wind clock and the bearing line.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const boxes = await page.evaluate(() =>
    ["#tiller", "#rope", "#windclock", "#bearing", "#pause"].map((selector) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    }),
  );
  const [helm, sheetRope, clock, bearing, pause] = boxes;
  // The bearing line sits clear above the helm (and the two-line coach message below it).
  expect(bearing.bottom).toBeLessThan(Math.min(helm.top, sheetRope.top) - 50);
  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(390);
    expect(box.bottom).toBeLessThanOrEqual(844);
  }
  expect(helm.right).toBeLessThan(sheetRope.left);
  expect(clock.bottom).toBeLessThan(sheetRope.top);
  expect(pause.bottom).toBeLessThan(sheetRope.top);
  await page.screenshot({ path: ".artifacts/screens/touch-phone.png" });
  expect(errors).toEqual([]);
});

test("switches to the keyboard on a sailing key and back to touch on a tap", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await startRiver(page);
  await page.waitForFunction(() => window.__tomtom?.frames() > 10);
  await page.waitForFunction(() => window.__tomtom.state().tick > 10, undefined, { timeout: 10_000 });
  const touchMode = () => page.evaluate(() => document.body.classList.contains("touch"));
  const cdp = await page.context().newCDPSession(page);
  const tap = async (x: number, y: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const viewport = page.viewportSize()!;

  // A sailing key hands over to the keyboard: the on-screen helm goes.
  await page.keyboard.press("ArrowDown");
  expect(await touchMode()).toBe(false);
  await expect(page.locator("#tiller")).toBeHidden();
  // A tap on the screen brings it back.
  await tap(viewport.width / 2, viewport.height * 0.45);
  expect(await touchMode()).toBe(true);
  await expect(page.locator("#tiller")).toBeVisible();

  // The tiller is still swinging the rudder over (holding → in the sim) when the same key goes down on the keyboard:
  // the tiller lets go first, so its release never cancels the key, and the key keeps steering.
  const box = (await page.locator("#tiller").boundingBox())!;
  const grip = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...grip, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: grip.x - 200, y: grip.y, id: 2 }] });
  await page.waitForFunction(() => window.__tomtom.state().held.has("ArrowRight"));
  await page.keyboard.down("ArrowRight");
  expect(await touchMode()).toBe(false);
  await page.waitForTimeout(900);
  const steering = await page.evaluate(() => {
    const state = window.__tomtom.state();
    return { steer: state.boat.steer, held: [...state.held] };
  });
  expect(steering.held).toEqual(["ArrowRight"]);
  expect(steering.steer).toBe(1);
  await page.keyboard.up("ArrowRight");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => [...window.__tomtom.state().held])).toEqual([]);
  expect(errors).toEqual([]);
});

test("the first drag after a sailing key steers the hidden tiller", async ({ page }) => {
  await page.goto("/");
  await startRiver(page);
  const box = (await page.locator("#tiller").boundingBox())!;
  const grip = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.press("ArrowDown");
  await dragHiddenTiller(page, grip);
});

test("a race started on the keyboard accepts its very first tiller drag", async ({ page }) => {
  await page.goto("/");
  await page.locator("#sail").waitFor();
  await page.keyboard.press("ArrowDown");
  await startRiver(page);
  const { width, height } = page.viewportSize()!;
  await dragHiddenTiller(page, { id: 1, x: width / 2, y: height - 75 });
});

async function dragHiddenTiller(page: Page, grip: { id: number; x: number; y: number }) {
  await expect(page.locator("#tiller")).toBeHidden();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [grip] });
  await expect(page.locator("#tiller")).toBeVisible();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...grip, x: grip.x - 120 }] });
  const steer = () => page.evaluate(() => window.__tomtom.state().boat.steer);
  await expect.poll(steer).toBeGreaterThan(0.8);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(steer).toBe(0);
}

test("the first vertical drag after a sailing key also hauls the rope", async ({ page }) => {
  await onNormal(page);
  await page.goto("/");
  await startRiver(page);
  const box = (await page.locator("#rope").boundingBox())!;
  const grip = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#rope")).toBeHidden();
  const sheet = () => page.evaluate(() => window.__tomtom.state().boat.sheet);
  const before = await sheet();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [grip] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...grip, y: grip.y + 80 }] });
  await expect.poll(sheet).toBeLessThan(before - 0.1);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("?touch=1 and ?touch=0 pin the controls", async ({ page }) => {
  await page.goto("/?touch=1");
  await page.waitForFunction(() => window.__tomtom?.frames() > 0);
  await page.keyboard.press("ArrowDown");
  expect(await page.evaluate(() => document.body.classList.contains("touch"))).toBe(true);
  await page.goto("/?touch=0");
  await page.waitForFunction(() => window.__tomtom?.frames() > 0);
  await page.touchscreen.tap(200, 200);
  expect(await page.evaluate(() => document.body.classList.contains("touch"))).toBe(false);
});

test("a buoy passed on the wrong side is called out, and the label, the message and the gold patch agree on the way back", async ({ page }) => {
  await page.goto("/?touch=1");
  await startRiver(page);
  await page.waitForFunction(() => window.__tomtom?.frames() > 10);
  // Racing up to the first buoy, with it on her left.
  await page.evaluate(() => {
    const state = window.__tomtom.state();
    const buoy = state.buoys.find((b) => b.radius > 0.4)!;
    const heading = 90, along = { x: Math.sin(heading * Math.PI / 180), z: Math.cos(heading * Math.PI / 180) };
    state.countdown = 0;
    state.sailors[0].recalled = false;
    for (const rival of state.rivals) rival.x += 400;
    Object.assign(state.boat, { phase: 1, leg: 0, heading, speed: 2, tack: "port", markAngle: undefined,
      x: buoy.x - 5 * along.x + 4 * along.z, z: buoy.z - 5 * along.z - 4 * along.x });
  });
  await expect(page.locator("#countdown")).toHaveText("MISSED!", { timeout: 15_000 });
  await expect(page.locator("#stage-label")).toHaveText("Go back");
  // A tiller goes the other way: pushed left, the boat turns right.
  const seen = await page.evaluate(async () => {
    const wrong: string[] = [];
    let turns = 0;
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const label = document.querySelector("#bearing")!.textContent!, message = document.querySelector("#message")!.textContent!;
      const push = document.querySelector<HTMLElement>("#tiller")!.dataset.push;
      const right = /right|starboard/i.test(label), left = /left|port/i.test(label);
      if (right || left) turns++;
      if ((right ? "left" : left ? "right" : "") !== push) wrong.push(label + " / push " + push);
      const asked = /Push the tiller (left|right)/.exec(message)?.[1];
      if (asked && push && asked !== push) wrong.push(message + " / push " + push);
    }
    return { wrong, turns };
  });
  expect(seen.wrong).toEqual([]);
  expect(seen.turns).toBeGreaterThan(5);
});
