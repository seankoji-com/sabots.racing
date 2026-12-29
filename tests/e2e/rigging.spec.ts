import { expect, test, type Page } from "@playwright/test";

type Card = { busy: boolean };
const cardIs = (page: Page, busy: boolean) => page.evaluate(busy => { (window as unknown as { card: Card }).card.busy = busy; }, busy);
const at = (page: Page) => page.evaluate(() => ({ tick: window.__tomtom.state().tick, frames: window.__tomtom.frames() }));

test("a first sail waits for a slow graphics card, says so, and shows nothing half ready", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", entry => { if (entry.type() === "error") errors.push(entry.text()); });
  // A card that says its shaders aren't finished for as long as it is busy.
  await page.addInitScript(() => {
    const card: Card = (window as unknown as { card: Card }).card = { busy: true };
    const COMPLETION_STATUS_KHR = 0x91b1, ask = WebGL2RenderingContext.prototype.getProgramParameter;
    WebGL2RenderingContext.prototype.getProgramParameter = function (program, name) {
      return name === COMPLETION_STATUS_KHR && card.busy ? false : ask.call(this, program, name);
    };
  });
  await page.goto("/?quality=" + info.project.name);
  const scene = page.locator("#scene"), note = page.locator("#rigging"), instruments = page.locator("#top");

  // The menu works meanwhile, with sky and water where the river will be.
  await expect(page.locator("#sail")).toBeVisible();
  await page.waitForFunction(() => window.__tomtom?.environment().ready);
  await page.waitForTimeout(500);
  expect((await at(page)).frames).toBe(0);
  await expect(scene).toHaveCSS("opacity", "0");
  await expect(note).toBeHidden();
  await cardIs(page, false);
  await page.waitForFunction(() => window.__tomtom.frames() > 2);
  await expect(scene).toHaveCSS("opacity", "1");

  // The harbour is all new again.
  await cardIs(page, true);
  await page.locator("#free-open").click();
  await page.locator("#outing [data-wind='9']").click();
  await expect(note).toBeVisible();
  await expect(note).toHaveText(/^Getting the river ready… \d+%/);
  await expect(instruments).toBeHidden();
  const held = await at(page);
  // Nothing to draw the window's new shape with yet, either.
  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(500);
  expect(await at(page)).toEqual(held);
  await expect(scene).toHaveCSS("opacity", "0");
  await page.screenshot({ path: `.artifacts/rigging-${info.project.name}.png` });

  // Losing the card meanwhile leaves the instruments and their way to the menu, and the wait starts again after it.
  const reset = await page.evaluateHandle(() => document.querySelector<HTMLCanvasElement>("#scene")!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!);
  await reset.evaluate(card => card.loseContext());
  await expect(note).toBeHidden();
  await expect(instruments).toBeVisible();
  await reset.evaluate(card => card.restoreContext());
  await expect(note).toBeVisible();
  await expect(instruments).toBeHidden();

  // The wait can end behind the pause menu.
  await page.keyboard.press("Escape");
  await expect(page.locator("#options")).toBeVisible();
  await cardIs(page, false);
  await expect(note).toBeHidden();
  await expect(scene).toHaveCSS("opacity", "1");
  await expect(instruments).toBeVisible();
  expect((await at(page)).tick).toBe(held.tick);
  await page.locator("#resume").click();
  await page.waitForFunction(from => window.__tomtom.state().tick > from + 30, held.tick);
  await expect(note).toBeHidden();
  await expect(instruments).toBeVisible();
  await expect(page.locator("#stage-label")).toHaveText("Free sail");
  expect(errors).toEqual([]);
});
