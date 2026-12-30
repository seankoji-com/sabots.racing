import { expect, test, type Page } from "@playwright/test";

async function openHarbour(page: Page, quality: string) {
  await page.goto("/?quality=" + quality + "&timeScale=8");
  await page.locator("#free-open").click();
  await expect(page.locator("#outing")).toBeVisible();
}

const sailing = (page: Page) => page.waitForFunction(() => {
  const race = window.__tomtom?.state();
  return race?.voyage && race.tick > 10;
});

const position = (page: Page) => page.evaluate(() => {
  const { tick, boat, voyage, wind, rivals } = window.__tomtom.state();
  return {
    x: boat.x, z: boat.z, tick, heading: boat.heading, wind: wind.speed, from: voyage?.sea.prevailing,
    metres: voyage?.metres, boats: voyage?.vessels.map(v => [v.x, v.z, v.heading]), rivals: rivals.length,
  };
});

test("only the club launches a boat and the pause chart only moves the view", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await openHarbour(page, info.project.name);
  await page.getByRole("button", { name: "Southerly" }).click();
  await page.locator("[data-wind='14']").click();
  await sailing(page);
  await expect(page.locator("#stage-label")).toHaveText("Free sail");
  await expect(page.locator("#clock-label")).toHaveText("Sailed");
  const start = await position(page);
  expect(start).toMatchObject({ from: 175, wind: 14, rivals: 0 });
  expect(start.boats).toHaveLength(17);
  expect(Math.hypot(start.x + 76, start.z - 112)).toBeLessThan(25);
  // Even a URL used to run race replays quickly must sail at normal speed.
  const timing = await page.evaluate(async () => {
    const race = window.__tomtom.state(), tick = race.tick, start = performance.now();
    await new Promise(resolve => setTimeout(resolve, 1100));
    return { ticks: race.tick - tick, seconds: (performance.now() - start) / 1000 };
  });
  expect(timing.ticks).toBeGreaterThan(0);
  expect(timing.ticks).toBeLessThanOrEqual(timing.seconds * 60 + 16);
  await page.keyboard.press("Escape");
  await page.locator("#course-map").click();
  const chart = page.locator("#harbour-map");
  await expect(chart).toBeVisible();
  const held = await position(page);
  await chart.locator("[data-map=overview]").click();
  await chart.locator("[data-map=in]").click();
  const canvas = chart.locator("canvas");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * .65, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .23, box.y + box.height * .4, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, 150);
  await canvas.click();
  await chart.locator("[data-map=boat]").click();
  await chart.locator("[data-map=close]").click();
  expect(await position(page)).toEqual(held);
  await page.locator("#resume").click();
  await page.waitForFunction(tick => window.__tomtom.state().tick > tick + 6, held.tick);
  expect((await position(page)).metres!).toBeGreaterThan(held.metres!);
  await page.keyboard.press("r");
  const end = page.locator("#end-voyage");
  await expect(end).toBeVisible();
  const saved = await position(page);
  await end.getByRole("button", { name: "Keep sailing" }).click();
  await page.waitForFunction(tick => window.__tomtom.state().tick > tick + 3, saved.tick);
  expect((await position(page)).metres!).toBeGreaterThanOrEqual(saved.metres!);
  await page.keyboard.press("Escape");
  await page.locator("#retry").click();
  const previous = await page.evaluateHandle(() => window.__tomtom.state());
  await end.getByRole("button", { name: "Start over" }).click();
  await page.waitForFunction(before => window.__tomtom.state() !== before, previous);
  await previous.dispose();
  await sailing(page);
  const fresh = await position(page);
  expect(fresh).toMatchObject({ from: 175, wind: 14 });
  expect(Math.hypot(fresh.x + 76, fresh.z - 112)).toBeLessThan(15);
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await expect(page.locator("#free-open")).toBeVisible();
  expect((await position(page)).boats).toBeUndefined();
  expect(errors).toEqual([]);
});

test("the end-sail choice takes effect before the next input", async ({ page }, info) => {
  await openHarbour(page, info.project.name);
  await page.locator("[data-wind='9']").click();
  await sailing(page);
  for (const choice of ["keep", "end"]) {
    await page.keyboard.press("r");
    const button = page.locator("#end-voyage [value=" + choice + "]");
    await expect(button).toBeVisible();
    // Observe the same task as the click. A queued close handler can leave
    // the original trip paused until after the next keypress.
    const after = await button.evaluate(el => {
      const before = window.__tomtom.state();
      (el as HTMLButtonElement).click();
      const now = window.__tomtom.state();
      return { paused: !!document.querySelector("#options[open]"), same: now === before, tick: now.tick };
    });
    expect(after.paused).toBe(false);
    expect(after.same).toBe(choice === "keep");
    if (choice === "end") expect(after.tick).toBe(0);
    else expect(after.tick).toBeGreaterThan(10);
  }
});

test.describe("a small phone at sea", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });

  test("the sun and the sounds of a Manly ferry crossing follow the sailing clock", async ({ page }, info) => {
    // On a software renderer the crossing can take longer than two minutes.
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/?quality=" + info.project.name + "&touch=1");
    await page.locator("#free-open").tap();
    await page.getByRole("button", { name: "Southerly" }).tap();
    await page.locator("[data-wind='9']").tap();
    await sailing(page);
    const elevation = () => page.evaluate(() => window.__tomtom.environment().sunElevation);
    const start = await elevation();
    await page.emulateMedia({ reducedMotion: "reduce" });

    // Sail into the scheduled F1 service off the Opera House. Let the
    // crossing itself decide when the horn, impact and landings sound.
    await page.evaluate(() => {
      const state = window.__tomtom.state();
      state.tick = 60 * 60;
      Object.assign(state.boat, { x: 4441, z: -1957, heading: 0, speed: 2.1, heel: 5, steer: 0 });
    });
    await page.waitForFunction(() => window.__tomtom.audio().levels.motor > .1);
    expect(await elevation()).toBeGreaterThan(start - 1);
    await page.locator("#pause").tap();
    const paused = await elevation();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    expect(await elevation()).toBe(paused);
    await page.locator("#resume").tap();
    await expect.poll(elevation).toBeLessThan(start - 15);
    await page.waitForFunction(() => {
      const { boat, tick } = window.__tomtom.state();
      return boat.wreck && tick - boat.wreck.tick > 3 * 60;
    });
    const { cues } = await page.evaluate(() => window.__tomtom.audio());
    const horn = cues.find(c => c.name === "rivercat-horn");
    const strikes = cues.filter(c => ["wreck-crash", "hull-landing", "swimmer-splash"].includes(c.name));
    expect(strikes.map(c => c.name)).toEqual(["wreck-crash", "hull-landing", "swimmer-splash", "swimmer-splash"]);
    expect(horn?.tick).toBeLessThan(strikes[0].tick);
    expect(strikes[2].tick).toBeLessThan(strikes[3].tick);
    expect(errors).toEqual([]);
  });

  test("the chart controls fit and a steering thumb misses the credit links", async ({ page }, info) => {
    await page.goto("/?quality=" + info.project.name + "&touch=1");
    await page.locator("#free-open").tap();
    await page.locator("[data-wind='9']").tap();
    await sailing(page);
    await page.locator("#pause").tap();
    await page.locator("#course-map").tap();
    const chart = page.locator("#harbour-map");
    await expect(chart).toBeVisible();
    const held = await position(page);
    const rows = await chart.locator(".chart-controls button").evaluateAll(buttons =>
      buttons.map(button => Math.round(button.getBoundingClientRect().top)));
    expect(rows).toHaveLength(4);
    expect(new Set(rows).size).toBe(1);
    await chart.locator("[data-map=in]").tap();
    await chart.locator("[data-map=boat]").tap();
    await page.setViewportSize({ width: 568, height: 320 });
    await chart.locator("[data-map=close]").tap();
    expect(await position(page)).toEqual(held);
    await page.locator("#resume").tap();
    await page.waitForFunction(tick => window.__tomtom.state().tick > tick + 3, held.tick);
    const tiller = await page.locator("#tiller").boundingBox();
    const credit = await page.locator("#credit").boundingBox();
    expect(credit!.y - tiller!.y - tiller!.height).toBeGreaterThanOrEqual(8);
  });
});

test("a bad chart blocks launch, then retries the raw chart independently of river detail", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  let allowRaw = false;
  await page.route(/\/environment\/port-jackson\.bin(\.gz)?(\?.*)?$/, route => {
    if (allowRaw && !route.request().url().includes(".bin.gz")) return route.continue();
    return route.fulfill({ body: "TTJ1truncated", contentType: "application/octet-stream" });
  });
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/environment\/lane-cove\.bin/, async route => { await wait; await route.continue(); });
  await openHarbour(page, info.project.name);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20000 });
  for (const wind of [5, 9, 14]) await expect(page.locator("[data-wind='" + wind + "']")).toBeDisabled();
  expect((await position(page)).boats).toBeUndefined();
  allowRaw = true;
  await retry.click();
  await page.locator("[data-wind='5']").click();
  await sailing(page);
  const before = await position(page);
  expect(before).toMatchObject({ from: 30, wind: 5, rivals: 0 });
  expect(await page.evaluate(() => window.__tomtom.environment().ready)).toBe(false);
  release();
  await page.waitForFunction(() => window.__tomtom.environment().ready, undefined, { timeout: 45000 });
  const after = await position(page);
  expect(after.metres!).toBeGreaterThanOrEqual(before.metres!);
  expect(after.boats).toHaveLength(17);
  expect(errors).toEqual([]);
});

test("a graphics reset freezes the trip and restores the sky and boat artwork", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await openHarbour(page, info.project.name);
  await page.getByRole("button", { name: "Westerly" }).click();
  await page.locator("[data-wind='9']").click();
  await sailing(page);
  await page.waitForFunction(() => window.__tomtom.environment().ready && window.__tomtom.state().tick > 60);
  const result = await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
    const extension = canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context");
    if (!extension) throw Error("Browser cannot exercise WebGL context restoration");
    const state = window.__tomtom.state(), boat = state.boat;
    const where = () => [state.tick, boat.x, boat.z, state.voyage!.metres];
    const lost = new Promise<void>(resolve => canvas.addEventListener("webglcontextlost", () => resolve(), { once: true }));
    const back = new Promise<void>(resolve => canvas.addEventListener("webglcontextrestored", () => resolve(), { once: true }));
    extension.loseContext();
    await lost;
    const before = where();
    await new Promise(resolve => setTimeout(resolve, 330));
    extension.restoreContext();
    await back;
    return { before, after: where(), same: window.__tomtom.state() === state };
  });
  expect(result.same).toBe(true);
  expect(result.before).toEqual(result.after);
  await page.waitForFunction(tick => window.__tomtom.state().tick > tick + 24, result.after[0]);
  const scene = await page.evaluate(() => new Promise<{ sky: number; white: number }>(resolve => requestAnimationFrame(() => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(document.querySelector<HTMLCanvasElement>("#scene")!, 0, 0, 120, 72);
    const pixels = ctx.getImageData(0, 0, 120, 9).data;
    let blue = 0;
    for (let i = 2; i < pixels.length; i += 4) blue += pixels[i];
    // Look below the horizon, centred on the cloth and hull. A blank
    // texture can leave a black hull and invisible sail under a blue sky.
    const craft = ctx.getImageData(42, 32, 36, 19).data;
    let white = 0;
    for (let i = 0; i < craft.length; i += 4) {
      if (craft[i] > 165 && craft[i + 1] > 165 && craft[i + 2] > 165) white++;
    }
    resolve({ sky: blue * 4 / pixels.length, white });
  })));
  expect(scene.sky).toBeGreaterThan(55);
  expect(scene.white).toBeGreaterThan(18);
  expect(errors).toEqual([]);
});
