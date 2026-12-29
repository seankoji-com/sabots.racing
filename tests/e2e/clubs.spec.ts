// Choosing a club: from the menu to a race, Free sail and the next visit.
import { expect, test, type Page } from "@playwright/test";

const CHART = /\/environment\/port-jackson\.bin(\.gz)?(\?.*)?$/;
const race = (page: Page) => page.evaluate(() => {
  const { boat, freeSail, tick } = window.__tomtom.state();
  return { venue: boat.course.venue, x: boat.x, z: boat.z, freeSail: !!freeSail, tick };
});
const drawing = (page: Page) => page.waitForFunction(() => window.__tomtom?.frames() > 3, null, { timeout: 60_000 });
const sailing = (page: Page) => page.waitForFunction(() => window.__tomtom.state().tick > 30, null, { timeout: 60_000 });
const club = (page: Page, name: string) => page.locator("#club-list button").filter({ has: page.locator("span").getByText(name, { exact: true }) });

function complaints(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", line => { if (line.type() === "error") errors.push(line.text()); });
  return errors;
}

async function choose(page: Page, name: string) {
  await page.getByRole("button", { name: /Change club/ }).click();
  await club(page, name).click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#clubs")).toBeHidden({ timeout: 30_000 });
}

test("a club chosen at the menu is where races and Free sail begin, now and on the next visit", async ({ page }, info) => {
  const errors = complaints(page);
  await page.goto("/?timeScale=4&quality=" + info.project.name);
  await drawing(page);
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
  await choose(page, "Rose Bay");
  await expect(page.locator("#current-club")).toHaveText("Rose Bay");
  await expect(page.locator("#choose-club")).toBeFocused();
  await expect(page.locator("#scene")).toHaveAccessibleName(/sailing at Rose Bay/);

  await page.locator("#sail").click();
  await expect(page.locator("#brief-club")).toHaveText("Rose Bay · Lower harbour");
  await expect(page.locator("#course-choice button")).toContainText(["Sprint", "Local laps", "Long course"]);
  await page.locator("#laps").click();
  await page.locator("#brief-start").click();
  await sailing(page);
  expect(await race(page)).toMatchObject({ venue: "rose-bay", freeSail: false });
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await expect(page.locator("#dock")).toBeVisible();

  await page.reload();
  await drawing(page);
  await expect(page.locator("#current-club")).toHaveText("Rose Bay");
  await page.locator("#free-open").click();
  await expect(page.locator("#outing")).toContainText("Cast off from Rose Bay.");
  await page.locator("[data-wind='9']").click();
  await sailing(page);
  const out = await race(page);
  expect(out.freeSail).toBe(true);
  // In harbour metres, off the Rose Bay ramp and nowhere near Lane Cove.
  expect(Math.hypot(out.x - 8750, out.z + 3600)).toBeLessThan(400);
  await page.keyboard.press("r");
  await expect(page.locator("#end-voyage")).toContainText("Every new sail starts at Rose Bay.");
  await page.locator("#end-voyage").getByRole("button", { name: "Start over" }).click();
  await sailing(page);
  expect((await race(page)).freeSail).toBe(true);
  expect(errors).toEqual([]);
});

test("going back to Lane Cove brings back the river and its course names", async ({ page }, info) => {
  const errors = complaints(page);
  await page.addInitScript(() => { if (!localStorage.getItem("tom-tom-home-club")) localStorage.setItem("tom-tom-home-club", "drummoyne"); });
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await expect(page.locator("#current-club")).toHaveText("Drummoyne");
  await choose(page, "Lane Cove");
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
  await page.locator("#sail").click();
  await expect(page.locator("#brief-club")).toBeHidden();
  await expect(page.locator("#course-choice button")).toContainText(["Sprint", "River laps", "Full river"]);
  await page.locator("#brief-start").click();
  await sailing(page);
  expect((await race(page)).venue).toBeUndefined();
  expect(errors).toEqual([]);
});

test("the list works from the keyboard, and Escape changes nothing", async ({ page }, info) => {
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await page.locator("#choose-club").focus();
  await page.keyboard.press("Enter");
  await expect(club(page, "Lane Cove")).toBeFocused();
  await expect(club(page, "Lane Cove")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await expect(club(page, "Greenwich")).toBeFocused();
  await expect(page.locator("#club-name")).toHaveText("Greenwich");
  await page.keyboard.press("End");
  await expect(club(page, "Snails Bay")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(club(page, "Lane Cove")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(page.locator("#clubs")).toBeHidden();
  await expect(page.locator("#choose-club")).toBeFocused();
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
  // It opens again on the club she sails from, not the one last looked at.
  await page.keyboard.press("Enter");
  await expect(page.locator("#club-name")).toHaveText("Lane Cove");
});

test("a club can be picked off the chart", async ({ page }, info) => {
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await page.locator("#choose-club").click();
  await expect(page.locator("#club-chart-status")).toBeHidden({ timeout: 30_000 });
  const chart = page.locator("#club-chart");
  // Watsons Bay's dot is its flag's colour.
  const dot = await chart.evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height), at = [];
    for (let i = 0; i < data.length; i += 4) {
      if (Math.abs(data[i] - 0xff) + Math.abs(data[i + 1] - 0x96) + Math.abs(data[i + 2] - 0x85) < 6) at.push(i / 4);
    }
    const middle = at[at.length >> 1];
    return { found: at.length, x: middle % el.width * el.clientWidth / el.width, y: Math.floor(middle / el.width) * el.clientHeight / el.height };
  });
  expect(dot.found).toBeGreaterThan(4);
  await chart.click({ position: dot });
  await expect(page.locator("#club-name")).toHaveText("Watsons Bay");
  await expect(club(page, "Watsons Bay")).toHaveAttribute("aria-pressed", "true");
});

test("without the harbour the sailor stays put, is told why, and can try again", async ({ page }, info) => {
  let blocked = true;
  await page.route(CHART, route => blocked ? route.fulfill({ body: "TTJ1truncated", contentType: "application/octet-stream" }) : route.continue());
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await page.locator("#choose-club").click();
  await expect(page.locator("#club-chart-status")).toContainText("Couldn’t load the chart.", { timeout: 20_000 });
  await club(page, "Putney").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#club-status")).toHaveText("Couldn’t load Putney. Check your connection, then try again.", { timeout: 20_000 });
  expect(await page.evaluate(() => localStorage.getItem("tom-tom-home-club"))).toBeNull();
  blocked = false;
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#clubs")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator("#current-club")).toHaveText("Putney");
});

test("a visit that can't load the harbour sails from Lane Cove, and keeps the choice for the next one", async ({ page }, info) => {
  let blocked = true;
  await page.route(CHART, route => blocked ? route.fulfill({ body: "TTJ1truncated", contentType: "application/octet-stream" }) : route.continue());
  await page.addInitScript(() => { if (!localStorage.getItem("tom-tom-home-club")) localStorage.setItem("tom-tom-home-club", "northbridge"); });
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
  await expect(page.locator("#club-label")).toHaveText("Couldn’t load Northbridge");
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await sailing(page);
  expect((await race(page)).venue).toBeUndefined();
  // Staying at Lane Cove for good can be chosen without the harbour. The list opens on it, so it is one press.
  const saved = () => page.evaluate(() => localStorage.getItem("tom-tom-home-club"));
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await page.locator("#choose-club").click();
  await page.locator("#clubs-back").click();
  expect(await saved()).toBe("northbridge");
  await page.locator("#choose-club").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#clubs")).toBeHidden();
  expect(await saved()).toBe("lane-cove");
  await expect(page.locator("#club-label")).toHaveText("Your club");
  await page.evaluate(() => localStorage.setItem("tom-tom-home-club", "northbridge"));
  blocked = false;
  await page.reload();
  await drawing(page);
  await expect(page.locator("#current-club")).toHaveText("Northbridge");
  await expect(page.locator("#club-label")).toHaveText("Your club");
});

test("a harbour that never arrives doesn't keep the sailor waiting", async ({ page }, info) => {
  await page.route(CHART, () => {});
  await page.addInitScript(() => localStorage.setItem("tom-tom-home-club", "northbridge"));
  await page.goto("/?quality=" + info.project.name);
  await expect(page.locator("#club-label")).toHaveText("Couldn’t load Northbridge", { timeout: 25_000 });
  await drawing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await sailing(page);
  expect((await race(page)).venue).toBeUndefined();
  expect(await page.evaluate(() => localStorage.getItem("tom-tom-home-club"))).toBe("northbridge");
});

test("a device that can't save the choice says it is for this visit only", async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem("tom-tom-home-club", "putney");
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    };
  });
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  await page.locator("#choose-club").click();
  await club(page, "Lane Cove").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#club-status")).toHaveText("You’re at Lane Cove for this visit. This device can’t save the change.");
  await page.locator("#clubs-back").click();
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
});

test("Back gives up a move that is still loading, and a race begun since is left alone", async ({ page }, info) => {
  let arrive!: () => void;
  const held = new Promise<void>(done => { arrive = done; });
  await page.route(CHART, async route => { await held; await route.continue(); });
  await page.goto("/?quality=" + info.project.name);
  await drawing(page);
  for (const giveUp of [() => page.locator("#clubs-back").click(), () => page.keyboard.press("Escape")]) {
    await page.locator("#choose-club").click();
    await club(page, "Putney").click();
    await page.getByRole("button", { name: "Sail from here" }).click();
    await expect(page.locator("#club-status")).toHaveText("Heading to Putney…");
    await giveUp();
    await expect(page.locator("#clubs")).toBeHidden();
  }
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await sailing(page);
  const before = await page.evaluateHandle(() => window.__tomtom.state());
  const arrived = page.waitForResponse(CHART);
  arrive();
  await (await arrived).finished();
  await page.waitForTimeout(1500);
  expect(await before.evaluate(state => state === window.__tomtom.state())).toBe(true);
  await expect(page.locator("#dock")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("tom-tom-home-club"))).toBeNull();
});

test("the menu and the list fit small screens", async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem("tom-tom-home-club", "abbotsford"));
  await page.goto("/?touch=1&quality=" + info.project.name);
  await drawing(page);
  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("#choose-club")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#choose-boat")).toBeInViewport({ ratio: 1 });
    await page.locator("#choose-club").click();
    await expect(page.locator("#club-chart-status")).toBeHidden({ timeout: 30_000 });
    await expect(club(page, "Abbotsford"), `hers is in sight at ${width}×${height}`).toBeInViewport({ ratio: .99 });
    for (const name of ["Lane Cove", "Watsons Bay", "Snails Bay"]) {
      await club(page, name).click();
      await expect(club(page, name)).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#club-name")).toHaveText(name);
      for (const part of ["#clubs-back", "#club-chart", "#club-name", "#club-confirm"]) {
        await expect(page.locator(part), `${part} at ${width}×${height}`).toBeInViewport({ ratio: 1 });
      }
    }
    expect(await page.locator("#clubs").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `.artifacts/screens/${info.project.name}-clubs-${width}.png` });
    await page.locator("#clubs-back").click();
  }
});
