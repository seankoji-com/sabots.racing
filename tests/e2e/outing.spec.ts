import { test, expect } from "@playwright/test";

test("Free sail shows a clean tack alongside the speedboat warning", async ({ page }, info) => {
  await page.clock.install({ time: new Date("2026-12-28T00:00:00Z") });
  await page.goto("/?quality=" + info.project.name);
  await page.waitForFunction(() => window.__tomtom?.environment().ready && window.__tomtom.frames() > 2);
  await page.clock.pauseAt(new Date("2026-12-28T01:00:00Z"));
  await page.evaluate(() => window.__tomtom.replay([
    { tick: 120, type: "down", key: "ArrowLeft" }, { tick: 310, type: "up", key: "ArrowLeft" },
  ], { assistance: "fun", physics: 7, freeWind: 12 }));
  for (let i = 0; i < 24; i++) await page.clock.fastForward(250);
  await expect(page.locator("#stage-label")).toHaveText("Clean tack");
  await expect(page.locator("#message")).toContainText("Speedboat coming!");
  for (let i = 0; i < 8; i++) await page.clock.fastForward(250);
  await expect(page.locator("#stage-label")).toHaveText("Free sail");
});

test("Flash and the fleet sail two-up only on Easy", async ({ page }, info) => {
  await page.goto("/?quality=" + info.project.name + "&touch=1&debugCam=portquarter");
  await page.waitForFunction(() => window.__tomtom?.frames() > 0);
  for (const assistance of ["fun", "expert", "club"] as const) {
    await page.evaluate(level => window.__tomtom.replay([], { assistance: level, player: "7117:Flash" }), assistance);
    await expect(page.locator("#scene")).toHaveAccessibleName(/Flash, sail 7117/);
    await page.waitForFunction(two => {
      const rivals = window.__tomtom.liveries().rivals;
      return rivals.length && rivals.every(r => r.crew === two && r.ready) &&
        (window.__tomtom.crew(0) !== null) === two && window.__tomtom.sailor(0)?.rigged;
    }, assistance === "fun");
    for (const direction of ["up", "down"]) {
      await expect(page.locator("#pads-weight ." + direction)).toBeHidden();
    }
    // On Easy the crew trims, so there is no mainsheet to haul; the tiller stays.
    await expect(page.locator("#rope")).toBeVisible({ visible: assistance !== "fun" });
    await expect(page.locator("#tiller")).toBeVisible();
    if (assistance === "fun") await expect(page.locator(".mainsheet")).toBeHidden();
    if (assistance === "fun") await page.screenshot({ path: ".artifacts/screens/flash-" + info.project.name + ".png" });
  }
});

test("free sailing warns before a gybe with the sheet out, except on Easy", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?quality=" + info.project.name);
  await page.locator("#free-open").click();
  await page.locator("[data-wind='9']").click();
  await expect(page.locator("#stage-label")).toHaveText("Free sail");
  const downwind = (sheet: number) => page.evaluate(out => {
    const { boat } = window.__tomtom.state();
    Object.assign(boat, { heading: (boat.from + 175) % 360, sheet: out, steer: 0 });
  }, sheet);
  for (const [assistance, warned] of [["club", true], ["expert", true], ["fun", false]] as const) {
    await page.keyboard.press("Escape");
    await page.locator("#paused-assist").selectOption(assistance);
    await page.locator("#resume").click();
    await page.waitForFunction(level => window.__tomtom.state().assistance === level, assistance);
    await downwind(0.96);
    if (warned) await expect(page.locator("#message")).toContainText("If you gybe, sheet in first");
    else {
      await page.waitForTimeout(500);
      await expect(page.locator("#message")).not.toContainText("If you gybe");
    }
  }
  expect(errors).toEqual([]);
});

test("a free sail stays separate from races and responds to pause settings", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?quality=" + info.project.name);
  await page.locator("#free-open").click();
  await page.locator("[data-wind='9']").click();
  await expect(page.locator("#stage-label")).toHaveText("Free sail");
  await page.waitForFunction(() => window.__tomtom.state().boat.speed > .1);
  expect(await page.evaluate(() => window.__tomtom.state().rivals.length)).toBe(0);
  await page.keyboard.press("Escape");
  await page.locator("#paused-assist").selectOption("fun");
  await page.locator("#camera-choice").click();
  await page.locator("#hud-choice").click();
  await page.locator("#resume").click();
  await page.waitForFunction(() => window.__tomtom.state().assistance === "fun");
  await page.waitForFunction(() => window.__tomtom.crew(0) !== null);
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await page.locator("#sail").click();
  await expect(page.locator("#assist")).toHaveValue("fun");
  await page.locator("#brief-start").click();
  await expect(page.locator("#race-stage")).toHaveText("Pre-start");
  expect(await page.evaluate(() => window.__tomtom.state().rivals.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__tomtom.liveries().rivals.every(r => r.crew))).toBe(true);
  expect(errors).toEqual([]);
});
