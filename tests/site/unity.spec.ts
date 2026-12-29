// The website: Unity draws the river, fetched behind a menu that works at once, and Three.js stands in for it.
import { devices, expect, test, type Page, type Route } from "@playwright/test";

declare global {
  interface Window { tomTomUpdate?: unknown }
}

const SCENERY = "**/assets/unity/*.data.br";
const unity = (page: Page) => page.evaluate(() => "unity" in window.__tomtom);
const sailing = (page: Page, frames = 5) =>
  page.waitForFunction(count => window.__tomtom?.frames() > count && window.__tomtom.environment().ready, frames, { timeout: 60_000 });
const tick = (page: Page) => page.evaluate(() => window.__tomtom.state().tick);
const aboard = (page: Page) => page.evaluate(() => window.__tomtom.state().boat.playerName);

/** Keeps the scenery from arriving until told, as a slow connection would. */
async function hold(page: Page) {
  let arrived!: () => void, asked = false;
  const release = new Promise<void>(done => { arrived = done; });
  await page.route(SCENERY, async (route: Route) => {
    asked = true;
    await release;
    await route.continue();
  });
  return { arrived, asked: () => asked };
}

function complaints(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", line => { if (line.type() === "error") errors.push(line.text()); });
  return errors;
}

test("the menu works while the player is fetched, and an early start waits for it with the sailor's choices", async ({ page }) => {
  const errors = complaints(page), scenery = await hold(page);
  await page.goto("/");
  await expect(page.locator("#sail")).toBeEnabled();
  await expect.poll(scenery.asked).toBe(true);
  await expect(page.locator("#river-still")).toBeVisible();
  // Nothing is in the way of choosing a boat, a difficulty and so on.
  await expect(page.locator("#rigging")).toBeHidden();
  await page.getByRole("button", { name: "Normal", exact: true }).click();
  await page.getByRole("button", { name: /Change boat/ }).click();
  await page.locator("#fleet-next").click();
  await page.locator("#fleet-confirm").click();
  const change = page.getByRole("button", { name: /Change boat/ });
  await expect(change).not.toContainText("Tom Tom · 7000");
  const boat = await aboard(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect(page.locator("#rigging")).toBeVisible();
  await expect(page.locator("#rigging")).toContainText(/Rigging your boat… \d+%/);
  await page.waitForTimeout(700);
  expect(await tick(page), "the race waits on its first tick").toBe(0);
  scenery.arrived();
  await sailing(page);
  await expect(page.locator("#rigging")).toBeHidden();
  await expect.poll(() => tick(page)).toBeGreaterThan(20);
  expect(await unity(page)).toBe(true);
  expect(boat).not.toBe("Tom Tom");
  expect(await aboard(page)).toBe(boat);
  expect(await page.evaluate(() => window.__tomtom.state().assistance)).not.toBe("fun");
  await expect(page.locator("#river-still")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the classic river can be sailed at once instead of waiting", async ({ page }) => {
  await hold(page);
  await page.goto("/");
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await page.getByRole("button", { name: "Sail the classic river now" }).click({ timeout: 15_000 });
  await sailing(page);
  expect(await unity(page)).toBe(false);
  await expect(page.locator("#dock")).toBeHidden();
  await expect.poll(() => tick(page)).toBeGreaterThan(20);
});

test("a player that can't be fetched leaves the sailor racing in the classic river, and says so to nobody", async ({ page }) => {
  await page.route(SCENERY, route => route.abort());
  await page.goto("/");
  // From the dock it changes over by itself.
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 30_000 });
  await sailing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(20);
  // And doesn't try again on this visit.
  await page.reload();
  await sailing(page);
  expect(await unity(page)).toBe(false);
});

test("Free sail opens in the player that has the harbour, and home goes back to Unity", async ({ page }) => {
  await page.goto("/");
  await sailing(page);
  await page.locator("#free-open").click();
  await page.locator("[data-wind='9']").click();
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom) && window.__tomtom.state().freeSail, null, { timeout: 40_000 });
  await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThan(20);
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await page.waitForFunction(() => window.__tomtom && "unity" in window.__tomtom, null, { timeout: 40_000 });
  await sailing(page);
  await expect(page.locator("#dock")).toBeVisible();
});

test("Settings changes the river, and remembers", async ({ page }) => {
  await page.goto("/");
  await sailing(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator("#engine-toggle")).toHaveText("River: New");
  await page.locator("#engine-toggle").click();
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 30_000 });
  await page.reload();
  await sailing(page);
  expect(await unity(page)).toBe(false);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator("#engine-toggle")).toHaveText("River: Classic");
  await page.locator("#engine-toggle").click();
  await page.waitForFunction(() => window.__tomtom && "unity" in window.__tomtom, null, { timeout: 30_000 });
});

test("a race in Unity pauses and carries on", async ({ page }) => {
  const errors = complaints(page);
  await page.goto("/?timeScale=8");
  await sailing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(300);
  await page.keyboard.press("Escape");
  await expect(page.locator("#options")).toBeVisible();
  const held = await tick(page);
  await page.waitForTimeout(400);
  expect(await tick(page)).toBe(held);
  await page.locator("#resume").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(held + 60);
  expect(errors).toEqual([]);
});

test("a tablet and a saver of data are never sent the Unity player", async ({ browser, baseURL }) => {
  for (const kind of ["tablet", "saver"]) {
    const context = await browser.newContext(kind === "tablet" ? { ...devices["iPad (gen 7)"], baseURL } : { baseURL });
    const page = await context.newPage(), fetched: string[] = [];
    page.on("request", request => { if (request.url().includes("/assets/unity/")) fetched.push(request.url()); });
    if (kind === "saver") await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));
    await page.goto("/");
    await sailing(page);
    expect(await unity(page), kind).toBe(false);
    expect(fetched, kind).toEqual([]);
    await context.close();
  }
});
