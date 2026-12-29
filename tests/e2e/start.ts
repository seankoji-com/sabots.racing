import type { Page } from "@playwright/test";

/** For a page not yet opened: a sailor on Normal, who trims the mainsheet and sails alone. On Easy the crew trims. */
export const onNormal = (page: Page) => page.addInitScript(() => {
  if (!localStorage.getItem("tom-tom-help")) localStorage.setItem("tom-tom-help", "club");
});

/**
 * Starts a race from the boatshed for art checks and recorded races, which then replay on the course they need.
 * It picks the one-lap sprint, whose four-boat fleet the performance budgets were set for; the full river course
 * races the whole club fleet.
 */
export async function startRiver(page: Page) {
  await page.locator("#sail").click();
  await page.locator("#sprint").click();
  await page.locator('#lap-choice [data-laps="1"]').click();
  await page.locator("#brief-start").click();
}
