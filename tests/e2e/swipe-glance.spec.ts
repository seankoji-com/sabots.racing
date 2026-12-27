import { expect, test, type Page } from "@playwright/test";
import { startRiver } from "./start";

test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

/** Degrees the view is turned from the bow. The camera leads and lags the boat by some, so look for big turns. */
const looking = (page: Page) => page.evaluate(() => {
  const t = window.__tomtom;
  return ((t.cameraHeading() - t.state().boat.heading + 540) % 360) - 180;
});
const steer = (page: Page) => page.evaluate(() => window.__tomtom.state().boat.steer);

test("swiping the water looks that way while the other hand steers", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/?quality=${info.project.name}&touch=1`);
  await startRiver(page);
  const cdp = await page.context().newCDPSession(page);
  await page.waitForFunction(() => window.__tomtom.state().countdown <= 0);
  const box = (await page.locator("#tiller").boundingBox())!;
  const water = { id: 1, x: 590, y: 500 };
  const grip = { id: 2, x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [water] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...water, x: water.x - 240 }] });
  await expect.poll(() => looking(page)).toBeLessThan(-55);
  expect(await steer(page)).toBe(0);

  // The tiller works with the view still held to port.
  const left = { ...water, x: water.x - 240 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [left, grip] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [left, { ...grip, x: grip.x + 100 }] });
  await expect.poll(() => steer(page)).toBeLessThan(-0.8);
  expect(await looking(page)).toBeLessThan(-45);

  // Across the boat to starboard, then let go of everything.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...water, x: water.x + 240 }, { ...grip, x: grip.x + 100 }] });
  await expect.poll(() => looking(page)).toBeGreaterThan(45);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => Math.abs(await looking(page))).toBeLessThan(35);
  await expect.poll(() => steer(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("the drag that brings the hidden tiller back steers without looking round", async ({ page }, info) => {
  await page.goto(`/?quality=${info.project.name}`);
  await startRiver(page);
  const cdp = await page.context().newCDPSession(page);
  await page.waitForFunction(() => window.__tomtom.state().countdown <= 0);
  const box = (await page.locator("#tiller").boundingBox())!;
  const grip = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#tiller")).toBeHidden();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [grip] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...grip, x: grip.x + 240 }] });
  await expect.poll(() => steer(page)).toBeLessThan(-0.8);
  // A swipe this long over open water would look about 87° to starboard by now.
  await page.waitForTimeout(400);
  expect(await looking(page)).toBeLessThan(45);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});
