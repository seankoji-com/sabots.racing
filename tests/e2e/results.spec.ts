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
