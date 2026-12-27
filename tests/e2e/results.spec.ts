import { expect, test, type Page } from "@playwright/test";
import { coursePoint, startLine } from "../../src/sim/boat";
import { startRiver } from "./start";

async function finish(page: Page) {
  await page.goto("/?timeScale=4");
  await startRiver(page);
  await page.evaluate(position => {
    window.__tomtom.replay([]);
    const race = window.__tomtom.state();
    race.countdown = 0;
    Object.assign(race.boat, position, { phase: 2, leg: 5, heading: 265, sheet: 0.8, tack: "starboard" });
  }, coursePoint(startLine.along + 12, 0));
  await expect(page.locator("#result")).toBeVisible({ timeout: 30000 });
}

test("return to the same results during replay and at the end", async ({ page }) => {
  await finish(page);
  const results = () => page.locator("#result-title, #result-copy, #skill-stars, #logbook").allTextContents();
  const before = await results();
  await page.locator("#sheet-open").click();
  const sheet = await page.locator("#sheet-race").textContent();
  await page.locator("#sheet-close").click();
  await page.locator("#watch").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#options")).toBeHidden();
  await expect(page.locator("#result")).toBeVisible();
  await page.locator("#watch").click();
  const scrub = page.locator("#scrub");
  await scrub.fill((await scrub.getAttribute("max"))!);
  await expect(page.locator("#play")).toHaveText("Play again");
  await page.getByRole("button", { name: "Back to results" }).click();
  await expect(page.locator("#result")).toBeVisible();
  expect(await results()).toEqual(before);
  await page.locator("#sheet-open").click();
  expect(await page.locator("#sheet-race").textContent()).toBe(sheet);
});

for (const [width, height] of [[390, 844], [320, 568]]) {
  test(`replay leaves the boat clear at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await finish(page);
    await page.locator("#watch").click();
    const notes = page.locator("#review-notes");
    await expect(notes).toHaveJSProperty("open", false);
    await notes.locator("summary").click();
    await expect(notes).toHaveJSProperty("open", true);
    const panel = (await notes.boundingBox())!;
    const controls = (await page.locator("#review-playback").boundingBox())!;
    const map = (await page.locator("#review-map-canvas").boundingBox())!;
    expect(map.height).toBeGreaterThanOrEqual(90);
    expect(map.x + map.width).toBeLessThanOrEqual(panel.x);
    expect(panel.y + panel.height).toBeLessThan(height / 2);
    expect(controls.y + controls.height).toBeLessThanOrEqual((await page.locator("#credit").boundingBox())!.y);
    expect(panel.y + panel.height).toBeLessThanOrEqual(controls.y);
    expect(controls.y + controls.height).toBeLessThanOrEqual(height);
  });
}

test("the smallest phone has room for the track after a finish or wreck", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const wreck of [false, true]) {
    if (wreck) {
      await page.goto("/?timeScale=4");
      await startRiver(page);
      await page.waitForFunction(() => window.__tomtom.state().countdown === 0);
      await page.evaluate(() => {
        const race = window.__tomtom.state();
        const { x, z, heading, leg } = race.boat;
        const angle = heading * Math.PI / 180;
        race.pass = {
          kind: "Speedboat", x: x + 9 * Math.sin(angle), z: z + 9 * Math.cos(angle),
          heading: (heading + 180) % 360, speed: 9, leg, age: 3, stern: 3.5, seen: false, clean: false,
        };
      });
      await expect(page.locator("#result-title")).toHaveText("Wrecked!", { timeout: 30000 });
      await expect(page.locator("#skill-stars")).toBeHidden();
    } else await finish(page);
    const ribbon = (await page.locator("#route-ribbon").boundingBox())!;
    const below = (await page.locator(wreck ? "#result-bar" : "#skill-stars").boundingBox())!;
    expect(below.y - ribbon.y - ribbon.height).toBeGreaterThanOrEqual(140);
    await expect(page.locator("#route-play")).toBeInViewport();
    await page.locator("#tab-notes").click();
    await expect.poll(async () => (await page.locator("#result-notes").boundingBox())?.height).toBeGreaterThan(100);
  }
});
