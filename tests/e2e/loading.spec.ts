import { test, expect, type Page } from "@playwright/test";

/** Chrome can't open capacitor:// pages, so this makes the built page take the test's http: address for the app's. */
async function openAsApp(page: Page, { holdGame = false } = {}) {
  await page.route((url) => url.pathname === "/" || /\/assets\/index-.*\.js$/.test(url.pathname), async (route) => {
    if (holdGame && route.request().url().endsWith(".js")) return; // never answered: the game is still loading
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll(/capacitor:(?!\/\/)/g, "http:") });
  });
  await page.goto("/?quality=low", { waitUntil: "commit" });
}

type Fault = "start" | "rest of the set-up" | "first draw" | "end of the first frame";
type Start = { loading: boolean; spoken: string; frames: number };
/**
 * Notes what is on show as the graphics set-up starts, which holds up the page, and how many frames came before it.
 * `broken` stops the graphics from starting, or fails the set-up after them, or the first frame as it draws or just after.
 */
async function watchGraphics(page: Page, broken?: Fault) {
  await page.addInitScript((broken) => {
    let frames = 0, drawing = false;
    const watched = window as unknown as { graphics?: unknown };
    const request = window.requestAnimationFrame;
    window.requestAnimationFrame = (draw) => request((now) => {
      drawing = true;
      frames++;
      try { draw(now); } finally { drawing = false; }
    });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (this.id === "scene") {
        const loading = document.getElementById("loading")!;
        watched.graphics ??= {
          loading: getComputedStyle(loading).display !== "none",
          spoken: loading.querySelector("[role=status]")!.textContent, frames,
        };
        if (broken === "start") return null;
      }
      return (getContext as (...args: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof getContext;
    const { drawElements } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      if (broken === "first draw" && drawing) throw new Error("no first frame");
      drawElements.apply(this, args);
    };
    const listen = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, ...args: Parameters<typeof listen>) {
      if (broken === "rest of the set-up" && this instanceof Element && this.id === "practise") throw new Error("no set-up");
      listen.apply(this, args);
    };
    const { toggle } = DOMTokenList.prototype;
    DOMTokenList.prototype.toggle = function (...args) {
      if (broken === "end of the first frame" && drawing && args[0] === "underway") throw new Error("no second frame");
      return toggle.apply(this, args);
    };
  }, broken);
}
const atGraphicsStart = (page: Page) => page.evaluate(() => (window as unknown as { graphics: Start }).graphics);

test("the iPad app draws its loading screen before the graphics start, then shows the menu", async ({ page }) => {
  await watchGraphics(page);
  await openAsApp(page);
  // Polling by the clock, as by default Playwright asks for frames too, and those would be counted.
  await page.waitForFunction(() => window.__tomtom?.frames() > 1, null, { polling: 100 });
  expect(await atGraphicsStart(page)).toEqual({ loading: true, spoken: "Getting the boat ready…", frames: 2 });
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#sail")).toBeVisible();
  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("html")).toHaveClass("native-app");
});

for (const broken of ["start", "rest of the set-up", "first draw", "end of the first frame"] as const) {
  test(`the iPad app says so when the game fails at the ${broken}`, async ({ page }) => {
    await watchGraphics(page, broken);
    await openAsApp(page);
    await expect(page.getByRole("alert")).toContainText("sabots.racing couldn’t start");
    // Resizing redraws the scene, which must not pass for the game running.
    await page.setViewportSize({ width: 900, height: 700 });
    await page.waitForTimeout(300);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.locator(".loading-wait")).toBeHidden();
    await expect(page.locator("#dock")).toBeHidden();
  });
}

test("the iPad app says so when the game can't be loaded", async ({ page }) => {
  await openAsApp(page);
  await page.route(/\/assets\/index-.*\.js$/, (route) => route.abort());
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByRole("alert")).toContainText("sabots.racing couldn’t start");
});

test("both loading messages fit in any window", async ({ page }) => {
  await openAsApp(page, { holdGame: true });
  await expect(page.locator(".loading-wait")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Getting the boat ready…" })).toHaveCount(1);
  const boat = page.locator("#loading svg");
  expect(await boat.evaluate((el) => getComputedStyle(el).animationName)).toBe("loading-rock");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await boat.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  for (const failed of [false, true]) {
    if (failed) await page.evaluate(() => document.documentElement.classList.add("app-failed"));
    for (const [width, height] of [[1180, 820], [1376, 1032], [1050, 700], [568, 320], [402, 486], [320, 568]]) {
      await page.setViewportSize({ width, height });
      for (const part of ["svg", ".loading-name", failed ? "[role=alert]" : ".loading-wait"]) {
        await expect(page.locator(`#loading ${part}`)).toBeInViewport({ ratio: 1 });
      }
      await page.screenshot({ path: `.artifacts/loading-${failed ? "failed" : "wait"}-${width}.png` });
    }
  }
});

test("the website has no loading screen", async ({ page }) => {
  await watchGraphics(page);
  await page.goto("/?quality=low");
  await page.waitForFunction(() => window.__tomtom?.frames() > 1);
  expect(await atGraphicsStart(page)).toEqual({ loading: false, spoken: "", frames: 0 });
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("html")).not.toHaveClass(/app-/);
});
