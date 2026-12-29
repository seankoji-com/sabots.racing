import { test, expect } from "@playwright/test";

const old = "https://tomtom.seankoji.com";
const site = "https://sabots.racing";
const key = "tom-tom-river-stars-v1";

test("only the requested old window can send saves and copying is optional", async ({ page, context }) => {
  // Exercise browser origin isolation with local files. Never visit production in the test suite.
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if ([old, site].includes(url.origin) && url.pathname === "/recover.html")
      return route.fulfill({ path: "public/recover.html" });
    if (url.origin === site && url.pathname === "/recovery.mjs")
      return route.fulfill({ path: "public/recovery.mjs", contentType: "text/javascript" });
    return route.fulfill({ body: "" });
  });
  await page.goto(site + "/recover.html");
  await page.evaluate(k => localStorage.setItem(k, '{"points":1}'), key);

  for (const replace of [false, true]) {
    const opened = page.waitForEvent("popup");
    await page.getByText("Find my old saves").click();
    const popup = await opened;
    await expect(popup.getByText("Send to sabots.racing")).toBeVisible();
    await popup.evaluate(k => {
      localStorage.setItem(k, '{"points":3}');
      localStorage.setItem("tom-tom-boat", "1490:Upbeat");
      localStorage.setItem("tom-tom-unknown", "ignore");
    }, key);
    await page.evaluate(origin => {
      dispatchEvent(new MessageEvent("message", { origin, source: window, data: { type: "saves-v1", entries: [] } }));
    }, old);
    await expect(page.locator("#status")).toContainText("Continue");
    await popup.getByText("Send to sabots.racing").click();
    await expect(page.locator("#status")).toContainText("Records found: 2");
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe('{"points":1}');
    if (replace) await page.getByRole("checkbox").check();
    await page.getByText("Copy saved records").click();
    await expect(page.locator("#status")).toContainText("Records copied");
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
      [key]: replace ? '{"points":3}' : '{"points":1}', "tom-tom-boat": "1490:Upbeat",
    });
    await page.reload();
  }
  await page.goto(old + "/recover.html");
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe('{"points":3}');
  await expect(page.getByRole("button")).toHaveCount(0);
});

test("a different opener cannot request old records", async ({ page, context }) => {
  await context.route("**/*", route => route.fulfill({ path: "public/recover.html" }));
  await page.goto("https://sabots.racing.example.org/recover.html");
  const opened = page.waitForEvent("popup");
  await page.evaluate(url => { window.open(url); }, old + "/recover.html");
  const popup = await opened;
  await popup.waitForLoadState();
  await popup.evaluate(() => {
    dispatchEvent(new MessageEvent("message", { source: opener, origin: "https://sabots.racing.example.org", data: "request-saves-v1" }));
  });
  await expect(popup.locator("#action")).toBeHidden();
});
