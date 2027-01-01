import { expect, test } from "@playwright/test";
import { challenges } from "../../src/challenges/runner";
import { sail } from "../fixtures/challenge-sailor";

test("Back restores the selected skill and lesson independently", async ({ page }) => {
  await page.addInitScript(id => localStorage.setItem("tom-tom-river-stars-v1", JSON.stringify({ [id]: 1 })), challenges[0].id);
  await page.goto("/?quality=low");
  await page.locator("#ladder-open").click();
  const dialog = page.locator("#river-dialog");
  for (const list of ["river-cards", "lesson-cards"]) {
    if (list === "lesson-cards") await dialog.locator(".fleet-link").click();
    const card = dialog.locator("#" + list + " button").nth(1);
    await card.click();
    await dialog.getByRole("button", { name: "Back", exact: true }).click();
    await expect(card).toBeFocused();
  }
  await dialog.getByRole("button", { name: "River ladder" }).click();
  await expect(dialog.locator("#river-cards button").nth(1)).toBeFocused();
});

test("sails all six river games then enters the club series", async ({ page }, info) => {
  test.setTimeout(350_000);
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  const quality = info.project.name;
  const shot = (id: string) => page.screenshot({ path: ".artifacts/screens/" + quality + "-river-" + id + ".png" });
  await page.goto("/?quality=" + quality);
  await page.waitForFunction(() => window.__tomtom?.frames() > 0);
  await page.locator("#ladder-open").click();
  await expect(page.locator("#river-dialog")).toBeVisible();
  await expect(page.locator("#river-cards button:disabled")).toHaveCount(5);
  await shot("ladder");
  const menu = page.locator("#ladder-open");
  for (const [i, challenge] of challenges.entries()) {
    const card = page.locator('[data-course="' + challenge.id + '"]');
    await card.click();
    await expect(page.locator("#river-dialog")).toContainText(challenge.brief);
    await page.getByRole("button", { name: "Set sail" }).click();
    await expect(page.locator("#race-stage")).toHaveText(challenge.skill);
    await shot(challenge.id);
    const { events, run } = sail(challenge);
    await page.evaluate(script => window.__tomtom.replayChallenge(script), events);
    await expect(page.locator(".river-medals")).toHaveText("★".repeat(run.stars!) + "☆".repeat(3 - run.stars!),
      { timeout: (challenge.seconds + 40) * 1000 });
    if (i === 0) {
      await page.keyboard.press("r");
      await expect(page.locator("#river-dialog")).toBeHidden();
      await page.reload();
      await menu.click();
      await expect(card).toContainText("★");
    } else await page.getByRole("button", { name: "River ladder", exact: true }).last().click();
  }
  await page.getByRole("button", { name: "Back to race" }).click();
  await expect(page.locator("body")).toHaveClass(/feel/);
  await page.keyboard.press("h");
  await expect(page.locator("#windclock")).toBeVisible();
  await page.locator("#pause").click();
  await page.locator("#home").click();
  await page.getByRole("button", { name: "Start club series" }).click();
  await page.locator("#brief-start").click();
  await expect(page.locator("#class-flag")).toBeVisible();
  expect(errors).toEqual([]);
});
