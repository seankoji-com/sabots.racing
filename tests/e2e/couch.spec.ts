import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

for (const [width, height] of [[390, 844], [667, 375]]) {
  test(`two players opens at the top and lets touch users leave at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?touch=1&quality=low");
    await page.locator("#couch-open").tap();
    await expect(page.locator("#couch-title")).toBeInViewport();
    await expect(page.getByText(/keyboard or gamepads to steer/)).toBeInViewport();
    const start = page.locator('.couch [data-act="start"]');
    await expect(start).toBeDisabled();
    await page.locator('.couch [data-act="mode"][data-value="trial"]').tap();
    await expect(start).toBeDisabled();
    await expect(page.locator(".couch .couch-note").first()).toContainText("keyboard");
    await page.keyboard.press("a");
    await expect(start).toBeEnabled();
    await page.locator('.couch [data-act="mode"][data-value="quick"]').tap();
    await page.locator('.couch [data-act="start"]').tap();
    const pause = page.locator('.couch [data-act="pause"]');
    await expect(pause).toBeInViewport();
    await expect(pause).toHaveCSS("background-color", "rgb(4, 30, 64)");
    await expect(pause).toHaveCSS("color", "rgb(255, 255, 255)");
    const box = await pause.evaluate(b => b.getBoundingClientRect().toJSON());
    expect(box.height).toBeGreaterThanOrEqual(44);
    if (width > height) expect(box.y + box.height / 2).toBeCloseTo(height / 2, 0);
    await pause.tap();
    await page.getByRole("button", { name: "Leave two-player" }).tap();
    await expect(page.locator("#couch-open")).toBeFocused();
  });
}

test("one gamepad can be passed between turns but cannot steer two boats at once", async ({ page }) => {
  await page.goto("/");
  await page.locator("#couch-open").tap();
  const start = page.locator('.couch [data-act="start"]');
  await expect(start).toBeDisabled();
  await page.evaluate(() => {
    const pad = { index: 0, id: "Test pad", connected: true, axes: [0, 0, 0, 0], buttons: [] };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  await expect(start).toBeDisabled();
  await page.locator('.couch [data-value="trial"]').tap();
  await expect(start).toBeEnabled();
  await start.tap();
  await expect(page.locator('.couch [data-act="pause"]')).toBeVisible();
  await page.evaluate(() => {
    Object.assign(navigator.getGamepads()[0]!, { connected: false });
    window.dispatchEvent(new Event("gamepaddisconnected"));
  });
  await expect(page.locator("#couch-pause-title")).toBeVisible();
  const keyboard = page.locator('.couch [data-act="keyboard"]');
  await expect(keyboard).toBeHidden();
  await page.keyboard.press("a");
  await expect(keyboard).toBeVisible();
  await page.getByRole("button", { name: "Change setup" }).click();
  await expect(start).toBeDisabled();
});
