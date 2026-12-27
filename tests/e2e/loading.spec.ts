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

/** Notes what is on show as the graphics set-up starts, which holds up the page. With `broken`, there are no graphics. */
async function watchGraphics(page: Page, broken = false) {
  await page.addInitScript((broken) => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (this.id === "scene") {
        const loading = document.getElementById("loading");
        (window as unknown as { graphics: unknown }).graphics ??= {
          loading: !!loading && getComputedStyle(loading).display !== "none",
          spoken: loading?.querySelector("[role=status]")?.textContent,
        };
        if (broken) return null;
      }
      return (real as (...args: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  }, broken);
}
const atGraphicsStart = (page: Page) =>
  page.evaluate(() => (window as unknown as { graphics: { loading: boolean; spoken: string } }).graphics);

test("the iPad app waits for its loading screen before the graphics start, then shows the menu", async ({ page }) => {
  await watchGraphics(page);
  await openAsApp(page);
  await page.waitForFunction(() => window.__tomtom?.frames() > 1);
  // The words for VoiceOver go in just before the wait for a drawn frame, which tests/loading-screen.test.ts covers.
  expect(await atGraphicsStart(page)).toEqual({ loading: true, spoken: "Getting the boat ready…" });
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#sail")).toBeVisible();
  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("html")).toHaveClass("native-app");
});

test("the iPad app says so when the game can't start", async ({ page }) => {
  await watchGraphics(page, true);
  await openAsApp(page);
  await expect(page.getByRole("alert")).toContainText("Tom Tom couldn’t start");
  await expect(page.getByText("Getting the boat ready…").first()).toBeHidden();
  await expect(page.locator("#dock")).toBeHidden();
});

test("the iPad app says so when the game can't be loaded", async ({ page }) => {
  await openAsApp(page);
  await page.route(/\/assets\/index-.*\.js$/, (route) => route.abort());
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByRole("alert")).toContainText("Tom Tom couldn’t start");
});

test("both loading messages fit in any window", async ({ page }) => {
  await openAsApp(page, { holdGame: true });
  await expect(page.locator(".loading-wait")).toBeVisible();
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
  expect(await atGraphicsStart(page)).toEqual({ loading: false, spoken: "" });
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("html")).not.toHaveClass(/app-/);
});
