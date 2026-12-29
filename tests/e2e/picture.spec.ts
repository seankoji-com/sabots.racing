// The picture the game picks for itself, Smooth or Sharp, until the sailor picks one (src/render/auto-sharp.ts).
import { expect, test } from "@playwright/test";
import { startRiver } from "./start";

test("reduced motion suspends blur without losing the sailor's choice", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?quality=low");
  await startRiver(page);
  await page.keyboard.press("Escape");
  const button = page.locator("#blur-toggle");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  // Let startup shader compilation finish before timing a live system preference change.
  await page.waitForFunction(() => window.__tomtom?.environment().ready && window.__tomtom.frames() > 2);
  await page.locator("#settings").click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(button).toHaveAttribute("aria-pressed", "true");
});

test("a press that lands before the button hears of reduced motion leaves the sailor's choice alone", async ({ page }) => {
  // The setting can change a moment before the page is told, so the test holds it there.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const list = real(query);
      if (query === "(prefers-reduced-motion: reduce)")
        Object.defineProperty(list, "matches", { get: () => document.documentElement.dataset.reduced === "1" });
      return list;
    };
  });
  await page.goto("/?quality=low");
  await startRiver(page);
  await page.keyboard.press("Escape");
  const button = page.locator("#blur-toggle"), choice = () => page.evaluate(() => localStorage.getItem("tom-tom-motion-blur"));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(await choice()).toBe("1");
  const pressed = await button.evaluate(b => {
    const enabled = !(b as HTMLButtonElement).disabled;
    document.documentElement.dataset.reduced = "1";
    (b as HTMLButtonElement).click();
    return { enabled, disabled: (b as HTMLButtonElement).disabled, label: b.textContent };
  });
  expect(pressed).toEqual({ enabled: true, disabled: true, label: "Motion blur off (reduced motion)" });
  expect(await choice()).toBe("1");
  await page.evaluate(() => { document.documentElement.dataset.reduced = "0"; });
  await expect(button).toBeEnabled();
  await expect(button).toHaveText("Motion blur on");
});

test("the picture turns Sharp where there is time for it, Smooth again where there is not, and is left alone once chosen", async ({ page }, info) => {
  // The clock is the test's, so frames come on time or late however busy this machine is. The graphics card's own time
  // would still be the machine's, so the page is told it cannot be had.
  await page.addInitScript(() => {
    const real = WebGL2RenderingContext.prototype.getExtension as (name: string) => unknown;
    WebGL2RenderingContext.prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
      return name === "EXT_disjoint_timer_query_webgl2" ? null : real.call(this, name);
    } as typeof WebGL2RenderingContext.prototype.getExtension;
  });
  let hour = 0;
  const race = async () => {
    await startRiver(page);
    await page.waitForFunction(() => window.__tomtom?.environment().ready && window.__tomtom.frames() > 10);
    await page.clock.pauseAt(new Date(`2026-12-13T0${++hour}:00:00Z`));
  };
  const button = page.locator("#sharp-toggle"), ratio = () => page.evaluate(() => window.__tomtom.pixelRatio());
  const frames = async (count: number, ms: number) => { for (let i = 0; i < count; i++) await page.clock.fastForward(ms); };

  await page.clock.install({ time: new Date("2026-12-13T00:00:00Z") });
  await page.goto("/?quality=" + info.project.name);
  await race();
  if (info.project.name === "low") {
    await frames(220, 16);
    expect(await button.evaluate(b => (b as HTMLButtonElement).hidden)).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("tom-tom-sharp-auto"))).toBeNull();
    return;
  }
  await expect(button).toHaveText("Picture: Smooth");
  const smooth = await ratio();
  await frames(220, 16);
  await expect(button).toHaveText("Picture: Sharp");
  expect(await ratio()).toBeGreaterThan(smooth);

  // It opens Sharp the next time, then finds the river too much for it.
  await page.clock.resume();
  await page.reload();
  await expect(button).toHaveText("Picture: Sharp");
  await race();
  await frames(60, 40);
  await expect(button).toHaveText("Picture: Smooth");
  expect(await ratio()).toBeLessThan(1);
  await frames(220, 16);
  await expect(button).toHaveText("Picture: Smooth");

  // The sailor asks for Sharp all the same, and gets it, late frames or no.
  await page.clock.resume();
  await page.keyboard.press("Escape");
  await button.click();
  await expect(button).toHaveText("Picture: Sharp");
  await page.reload();
  await race();
  await frames(60, 40);
  await expect(button).toHaveText("Picture: Sharp");
  expect(await ratio()).toBe(1);
});
