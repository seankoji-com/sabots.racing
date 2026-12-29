import { chromium, expect } from "@playwright/test";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 5327 } });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e); });
  page.on("console", m => {
    if (m.type() === "error") { errors.push(m.text()); console.error(m.text()); }
  });
  const base = server.resolvedUrls.local[0];
  const quality = process.argv[2] ?? "low";
  await page.goto(base);
  await page.keyboard.press("Backquote");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("sabots.racing Studio", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.includes("/studio-")))).toBe(false);
  await page.goto(base + "?studio&quality=" + quality);
  const river = page.getByLabel("Ripples", { exact: true });
  await expect(river).toBeVisible({ timeout: 20000 });
  const click = name => page.getByRole("button", { name, exact: true }).click();
  await click("Freeze");
  await expect(page.getByRole("button", { name: "Resume", exact: true }).first()).toBeVisible();
  await river.fill("1.6");
  await click("Show original");
  await expect(page.getByRole("button", { name: "Save preset" })).toBeDisabled();
  await expect(river).toHaveValue("1");
  await click("Show edits");
  await expect(river).toHaveValue("1.6");
  await page.locator("details[open] summary button").click();
  await expect(river).toHaveValue("1");
  await river.fill("1.6");
  await page.getByLabel("Preset name").fill("River test");
  await page.keyboard.press("Backquote");
  await click("Open Studio");
  await expect(page.getByLabel("Preset name")).toHaveValue("River test");
  await click("Save preset");
  await click("Reset all");
  await expect(river).toHaveValue("1");
  await page.reload();
  await page.getByLabel("Load preset").selectOption("River test", { timeout: 15000 });
  await expect(river).toHaveValue("1.6");
  const download = page.waitForEvent("download");
  await click("Export JSON");
  await expect((await download).suggestedFilename()).toBe("River test.json");
  await click("Hide studio");
  await expect(river).toBeHidden();
  await click("Open Studio");
  await expect(river).toBeVisible();
  await click("Hide studio");
  await page.keyboard.press("Backquote");
  await expect(river).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + `?studio&touch=1&quality=${quality}&debugCam=abeam`);
  await click("Hide studio");
  const reopen = page.getByRole("button", { name: "Open Studio" });
  for (const [width, height] of [[390, 844], [1024, 768], [568, 320], [480, 320]]) {
    await page.setViewportSize({ width, height });
    const button = await reopen.boundingBox();
    for (const selector of ["#tiller", "#rope", "#rope .helm-label", "#windclock", ".windclock-name"]) {
      const control = page.locator(selector);
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      const clear = button.x + button.width <= box.x || box.x + box.width <= button.x
        || button.y + button.height <= box.y || box.y + box.height <= button.y;
      expect(clear, `Open Studio covers ${selector} at ${width} × ${height}`).toBe(true);
    }
  }
  await reopen.click();
  await expect(river).toBeVisible();
  expect(errors).toEqual([]);
} finally {
  await browser?.close();
  await server.close();
}
