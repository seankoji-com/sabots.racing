// The website: Unity draws the river, fetched behind a menu that works at once, and Three.js stands in for it.
import { readFileSync } from "node:fs";
import { devices, expect, test, type Page, type Route } from "@playwright/test";
import { coursePoint, startLine } from "../../src/sim/boat";
import { AHEAD } from "../../unity/Web/packet";

declare global {
  interface Window { tomTomUpdate?: unknown }
}

const SCENERY = "**/assets/unity/*.data.br";
const unity = (page: Page) => page.evaluate(() => "unity" in window.__tomtom);
const sailing = (page: Page, frames = 5) =>
  page.waitForFunction(count => window.__tomtom?.frames() > count && window.__tomtom.environment().ready, frames, { timeout: 60_000 });
const tick = (page: Page) => page.evaluate(() => window.__tomtom.state().tick);
/** How loud the game is just now, from the sound it sends to the speakers. */
const loudness = (page: Page) => page.evaluate(async () => {
  const { stream, release } = window.__tomtom.captureAudio(), context = new AudioContext();
  try {
    const meter = context.createAnalyser(), samples = new Float32Array(meter.fftSize = 16384);
    context.createMediaStreamSource(stream).connect(meter);
    await new Promise(done => setTimeout(done, 600));
    meter.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
  } finally {
    release();
    await context.close();
  }
});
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
  // Having asked for it, the sailor isn't sent back to wait again.
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await expect(page.locator("#dock")).toBeVisible();
  await page.waitForTimeout(500);
  expect(await unity(page)).toBe(false);
});

for (const fault of ["a graphics reset", "Unity stopping"]) {
  test(fault + " in the middle of a race carries it over just as it was", async ({ page }) => {
    await page.goto("/?timeScale=4");
    await sailing(page);
    await page.locator("#sail").click();
    await page.locator("#brief-start").click();
    await page.keyboard.down("ArrowLeft");
    await expect.poll(() => tick(page)).toBeGreaterThan(200);
    await page.keyboard.up("ArrowLeft");
    await expect.poll(() => tick(page)).toBeGreaterThan(900);
    const before = await page.evaluate(fault => {
      if (fault === "Unity stopping") window.tomTomUpdate = () => 0;
      else document.querySelector<HTMLCanvasElement>("#scene")!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
      const { tick, boat: { x, z, heading } } = window.__tomtom.state();
      return { tick, x, z, heading };
    }, fault);
    await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 30_000 });
    await expect(page.locator("#options-title")).toHaveText("The picture had to restart. Sail on?");
    const after = await page.evaluate(() => {
      const { tick, boat: { x, z, heading } } = window.__tomtom.state();
      return { tick, x, z, heading };
    });
    // A frame or two may have been sailed as it failed.
    expect(after.tick - before.tick).toBeGreaterThanOrEqual(0);
    expect(after.tick - before.tick).toBeLessThan(40);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(2);
    expect(Math.abs(after.heading - before.heading)).toBeLessThan(15);
    await page.locator("#resume").click();
    await expect.poll(() => tick(page), { timeout: 20_000 }).toBeGreaterThan(after.tick + 30);
  });
}

/** How far the view is open, and how many degrees that is off the bow. Unity's z is north. */
const ahead = (page: Page) => page.evaluate(at => new Promise<{ open: number; off: number }>(done => {
  const host = window as unknown as { tomTomUpdate: (f: Float32Array) => number }, update = host.tomTomUpdate;
  host.tomTomUpdate = f => {
    const version = update(f);
    if (version) {
      host.tomTomUpdate = update;
      const bow = window.__tomtom.state().boat.heading, way = Math.atan2(f[at], f[at + 1]) * 180 / Math.PI;
      done({ open: Math.hypot(f[at], f[at + 1]), off: Math.abs((way - bow + 900) % 360 - 180) });
    }
    return version;
  };
}), AHEAD);

test("the Unity sun crosses the sky while sailing and stays at the chosen hour for reduced motion", async ({ page }) => {
  const errors = complaints(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?time=afternoon");
  await sailing(page);
  expect(await unity(page)).toBe(true);
  // Read the actual frame sent to the running player. The sun vector is
  // five floats before the way ahead. Y is its elevation above the water.
  const light = () => page.evaluate(at => new Promise<number[]>(done => {
    const host = window as unknown as { tomTomUpdate: (f: Float32Array) => number }, update = host.tomTomUpdate;
    host.tomTomUpdate = f => {
      const version = update(f);
      if (version) {
        host.tomTomUpdate = update;
        done([f[at - 4], f[28], f[at + 2]]);
      }
      return version;
    };
  }), AHEAD);
  const start = await light();
  expect(start[0]).toBeGreaterThan(.7);
  expect(start.slice(1)).toEqual([0, 0]);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(30);
  await page.evaluate(() => { window.__tomtom.state().tick = 90 * 60; });
  const [height, evening] = await light();
  expect(height).toBeLessThan(start[0] - .31);
  expect(height).toBeGreaterThan(.2);
  expect(evening).toBeGreaterThan(.5);
  expect(evening).toBeLessThan(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(light).toEqual([start[0], 0, 1]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(async () => (await light())[0]).toBeLessThan(.4);
  expect(errors).toEqual([]);
});

test("the player's sail is told where the way ahead is, but not at the dock", async ({ page }) => {
  await page.goto("/");
  await sailing(page);
  expect((await ahead(page)).open).toBe(0);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(30);
  await expect.poll(async () => (await ahead(page)).open).toBeCloseTo(1, 3);
  expect((await ahead(page)).off).toBeLessThan(10);
});

test("the sail is whole in a replay", async ({ page }) => {
  await page.goto("/?timeScale=4");
  await sailing(page);
  await page.evaluate(position => {
    window.__tomtom.replay([]);
    const race = window.__tomtom.state();
    race.countdown = 0;
    Object.assign(race.boat, position, { phase: 2, leg: 5, heading: 265, sheet: 0.8, tack: "starboard" });
  }, coursePoint(startLine.along + 12, 0));
  await expect(page.locator("#result")).toBeVisible({ timeout: 30_000 });
  expect(await unity(page)).toBe(true);
  await page.locator("#watch").click();
  await expect(page.locator("#review")).toBeVisible();
  // Long enough for the view to have opened, had it been going to.
  const opened = await tick(page);
  await expect.poll(() => tick(page)).toBeGreaterThan(opened + 120);
  expect((await ahead(page)).open).toBe(0);
});

/** Loses the graphics card, as far as the page can tell. */
const loseGraphics = (page: Page) => page.evaluate(() =>
  document.querySelector<HTMLCanvasElement>("#scene")!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());

test("the race goes on while another window has the keyboard", async ({ page }) => {
  const errors = complaints(page);
  await page.goto("/");
  await sailing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(30);
  // Playwright's pages always believe they have the keyboard, so this is what the browser would have told it.
  await page.evaluate(() => {
    dispatchEvent(new Event("blur"));
    document.querySelector("#scene")!.dispatchEvent(new Event("blur"));
  });
  const left = await tick(page);
  // Longer than it takes to decide that Unity has stopped.
  await page.waitForTimeout(7000);
  expect(await unity(page)).toBe(true);
  expect(await tick(page)).toBeGreaterThan(left + 240);
  expect(errors).toEqual([]);
});

test("a race waiting behind the river ladder is carried over with it", async ({ page }) => {
  await page.goto("/?timeScale=4");
  await sailing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(400);
  await page.keyboard.press("Escape");
  const before = await tick(page);
  await page.locator("#skills").click();
  await page.locator(".river-card").first().click();
  await page.getByRole("button", { name: "Set sail" }).click();
  await page.waitForTimeout(300);
  await loseGraphics(page);
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 30_000 });
  await page.getByRole("button", { name: "Back to sailing" }).click();
  await expect.poll(() => tick(page)).toBeGreaterThan(before + 30);
  expect(await tick(page)).toBeLessThan(before + 2000);
});

test("if the browser then refuses to draw in 3D, it says so and keeps the race for another try", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("refuse") !== "1") return;
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : real.call(this, kind as "2d", ...rest as []);
    } as typeof real;
  });
  await page.goto("/?timeScale=4");
  await sailing(page);
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page)).toBeGreaterThan(400);
  await page.evaluate(() => sessionStorage.setItem("refuse", "1"));
  await loseGraphics(page);
  await expect(page.locator("#rigging")).toContainText("The river couldn't be drawn.", { timeout: 30_000 });
  await page.evaluate(() => sessionStorage.removeItem("refuse"));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#options-title")).toHaveText("The picture had to restart. Sail on?", { timeout: 30_000 });
  expect(await tick(page)).toBeGreaterThan(400);
});

test("a finished race carried over keeps its result, and isn't counted twice", async ({ page }) => {
  const events = JSON.parse(readFileSync("tests/fixtures/learn-script.json", "utf8"));
  await page.addInitScript(events => sessionStorage.setItem("tom-tom-launch", JSON.stringify(
    { engine: "three", options: { startMode: "learn" }, sailed: { events, tick: 40_000, practice: false } })), events);
  await page.goto("/");
  await sailing(page);
  await expect(page.locator("#result")).toBeVisible();
  expect(await page.evaluate(() => window.__tomtom.state().boat.finishTime)).toBeCloseTo(337.800981, 5);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => /best|ghost|season/.test(key)))).toEqual([]);
});

test("losing the graphics card doesn't end a two-player game, and the river isn't heard over it", async ({ page }) => {
  await page.goto("/");
  await sailing(page);
  await page.getByRole("button", { name: "Turn on sound" }).click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(.0005);
  await page.locator("#couch-open").click();
  await expect(page.locator("#couch-title")).toBeVisible();
  await expect.poll(() => loudness(page)).toBeLessThan(.00002);
  await page.evaluate(() => document.querySelector<HTMLCanvasElement>("#scene")!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
  await page.waitForTimeout(800);
  await expect(page.locator("#couch-title")).toBeVisible();
  expect(await unity(page)).toBe(true);
  await page.getByRole("button", { name: "Back to dock" }).click();
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 30_000 });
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

test("another club opens in the player that can draw it, and Lane Cove goes back to Unity", async ({ page }) => {
  const errors = complaints(page);
  await page.goto("/");
  await sailing(page);
  await page.getByRole("button", { name: /Change club/ }).click();
  await page.locator("[data-club=watsons-bay]").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await page.waitForFunction(() => window.__tomtom && !("unity" in window.__tomtom), null, { timeout: 40_000 });
  await page.waitForFunction(() => window.__tomtom.frames() > 5, null, { timeout: 60_000 });
  await expect(page.locator("#current-club")).toHaveText("Watsons Bay");
  // The other river can't be asked for here.
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator("#engine-toggle")).toBeHidden();
  await page.keyboard.press("Escape");
  await page.locator("#sail").click();
  await page.locator("#brief-start").click();
  await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThan(20);
  expect(await page.evaluate(() => window.__tomtom.state().boat.course.venue)).toBe("watsons-bay");
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await page.getByRole("button", { name: /Change club/ }).click();
  await page.locator("[data-club=lane-cove]").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await page.waitForFunction(() => window.__tomtom && "unity" in window.__tomtom, null, { timeout: 40_000 });
  await sailing(page);
  await expect(page.locator("#current-club")).toHaveText("Lane Cove");
  expect(errors).toEqual([]);
});

test("a browser that keeps nothing is told why it can't change club", async ({ page }) => {
  await page.addInitScript(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    };
  });
  await page.goto("/");
  await sailing(page);
  await page.getByRole("button", { name: /Change club/ }).click();
  await page.locator("[data-club=putney]").click();
  await page.getByRole("button", { name: "Sail from here" }).click();
  await expect(page.locator("#club-status")).toHaveText("Can’t change club. Allow storage on this device first.", { timeout: 20_000 });
  expect(await unity(page)).toBe(true);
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

test("a tablet, a small computer and a saver of data are never sent the Unity player", async ({ browser, baseURL }) => {
  for (const kind of ["tablet", "small", "saver"]) {
    const context = await browser.newContext(kind === "tablet" ? { ...devices["iPad (gen 7)"], baseURL } : { baseURL });
    const page = await context.newPage(), fetched: string[] = [];
    page.on("request", request => { if (request.url().includes("/assets/unity/")) fetched.push(request.url()); });
    if (kind === "small") await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { value: 4 }));
    if (kind === "saver") await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));
    await page.goto("/");
    await sailing(page);
    expect(await unity(page), kind).toBe(false);
    expect(fetched, kind).toEqual([]);
    await context.close();
  }
});
