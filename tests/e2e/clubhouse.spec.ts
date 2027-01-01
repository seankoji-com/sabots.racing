import { expect, test } from "@playwright/test";

test("flies a pennant on the dock and keeps the original sailor’s results on switch", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => {
    if (localStorage.getItem("tom-tom-clubhouse-v1")) return;
    localStorage.setItem("tom-tom-clubhouse-v1", JSON.stringify({ badges: ["wash"] }));
    localStorage.setItem("tom-tom-club-series-river", JSON.stringify({ seed: 2, results: [[380, 395, 410, 432, 464, null]] }));
  });
  await page.goto("/");
  const open = page.locator("#clubhouse-open");
  const panel = page.locator("#clubhouse");
  await open.click();
  await expect(panel.locator(".mine")).toContainText("Tom Tom");
  await expect(panel.locator(".mine")).toContainText("6:20");
  await expect(panel).toContainText("Rivalries");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await panel.getByText("Awards", { exact: true }).click();
  await expect(panel.locator('[data-flag="2"]')).toBeDisabled();
  await panel.locator('[data-flag="1"]').click();
  await expect(page.locator("#club-pennant")).toHaveCount(1);
  await panel.getByText("Sailors", { exact: true }).click();
  await Promise.all([page.waitForEvent("load"), panel.locator('[data-slot="2"]').click()]);
  await open.click();
  await expect(panel).toContainText("Start a club series");
  await expect(page.locator("#club-pennant")).toHaveCount(0);
  await panel.getByText("Sailors", { exact: true }).click();
  await Promise.all([page.waitForEvent("load"), panel.locator('[data-slot="1"]').click()]);
  await open.click();
  await expect(panel.locator(".mine")).toContainText("Tom Tom");
  await expect(page.locator("#club-pennant")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("keeps a sailor's unsaved flag through a failed switch and retries before reload", async ({ page }) => {
  await page.goto("/?quality=low");
  await page.locator("#clubhouse-open").click();
  const panel = page.locator("#clubhouse");
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "tom-tom-clubhouse-v1" && !sessionStorage.getItem("allow-save"))
        throw new DOMException("Storage full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await panel.getByText("Awards", { exact: true }).click();
  await panel.locator('[data-flag="0"]').click();
  await expect(panel.getByRole("alert")).toContainText("Keep it open");
  await expect(panel.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await panel.getByText("Sailors", { exact: true }).click();
  await panel.locator('[data-slot="2"]').click();
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tom-tom-active-sailor"))).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("allow-save", "1"));
  await Promise.all([page.waitForEvent("load"), panel.locator('[data-slot="2"]').click()]);
  expect(await page.evaluate(() => localStorage.getItem("tom-tom-active-sailor"))).toBe("2");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tom-tom-clubhouse-v1")!).flag)).toBe(0);
});
