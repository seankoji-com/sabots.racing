// The sizes an iPad window can give the game (docs/ipad.md): the home screen, Settings, a race
// with the touch controls and the finish card must all stay usable.
import { expect, test } from "@playwright/test";
import { coursePoint, startLine } from "../../src/sim/boat";
import { onNormal, startRiver } from "./start";

test.use({ hasTouch: true });

const SIZES = [
  { name: "iPad mini window", width: 1002, height: 578 },
  { name: "iPad mini full screen", width: 1133, height: 744 },
  { name: "tall window on an upright 13-inch iPad", width: 1050, height: 1200 },
  // Smaller than the minimum window: seen before the minimum was set, and the minimum is only a preference.
  { name: "narrow upright window", width: 402, height: 486 },
  // Tall enough to miss the short-phone layout in route.css, so the result box and Skip share the top of the map.
  { name: "narrow tall window", width: 402, height: 750 },
];

for (const size of SIZES) {
  test(`${size.name} (${size.width}x${size.height}) stays usable`, async ({ page }) => {
    await page.setViewportSize(size);
    await onNormal(page);
    await page.goto("/?touch=1");
    // A trial click scrolls the control into view and fails if something else covers it.
    const usable = async (...selectors: string[]) => {
      for (const selector of selectors) await page.locator(selector).click({ trial: true, timeout: 10_000 });
    };
    // Finishing the animations first, so a dialog that is still fading in shows up.
    const shot = (screen: string) => page.screenshot({ path: `.artifacts/screens/window-${size.width}x${size.height}-${screen}.png`, animations: "disabled" });

    await shot("home");
    await usable("#sail", "#settings", "#speaker");
    await page.locator("#settings").click();
    await usable("#volume", "#quality-toggle", "#resume");
    await shot("settings");
    await page.locator("#resume").click();

    await startRiver(page);
    await page.waitForFunction(() => window.__tomtom.frames() > 10);
    await shot("race");
    await usable("#tiller", "#rope", "#pause");
    const boxes = await Promise.all(["#tiller", "#rope"].map((s) => page.locator(s).boundingBox()));
    for (const box of boxes) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
    const [tiller, rope] = boxes;
    expect(tiller!.x + tiller!.width <= rope!.x || rope!.x + rope!.width <= tiller!.x).toBe(true);

    // Put the boat just short of the finish on its last leg.
    await page.evaluate((position) => {
      window.__tomtom.replay([]);
      const race = window.__tomtom.state();
      race.countdown = 0;
      Object.assign(race.boat, position, { phase: 2, leg: 5, heading: 265, sheet: 0.8, tack: "starboard" });
    }, coursePoint(startLine.along + 12, 0));
    await expect(page.locator("#result")).toBeVisible({ timeout: 60_000 });
    await shot("finish");
    // The result and boat names stay clear of the Skip button: both the card holding them and
    // the text itself, which a long name can push outside its card.
    const covered = await page.evaluate(() => {
      const skip = document.querySelector("#route-play")!.getBoundingClientRect();
      const ribbon = document.querySelector("#route-ribbon")!;
      const boxes = [ribbon.getBoundingClientRect()];
      const texts = document.createTreeWalker(ribbon, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        boxes.push(...range.getClientRects());
      }
      return boxes.filter((b) => b.right > skip.left && b.left < skip.right && b.bottom > skip.top && b.top < skip.bottom).length;
    });
    expect(covered).toBe(0);
    for (const button of await page.locator("#result button:visible").all()) await button.click({ trial: true });
    expect(await page.locator("#result button:visible").count()).toBeGreaterThan(0);
  });
}
