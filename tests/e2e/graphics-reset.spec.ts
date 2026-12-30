import { expect, test } from "@playwright/test";
import { startRiver } from "./start";

test("the sky and its reflection survive a graphics reset during a race", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", entry => { if (entry.type() === "error") errors.push(entry.text()); });
  let clouds = 0;
  page.on("request", request => { if (/\/river-clouds(-small)?\.webp$/.test(request.url())) clouds++; });
  await page.goto("/?fixedDpr&quality=" + info.project.name);
  await startRiver(page);
  await page.evaluate(() => window.__tomtom.look("club"));
  await page.waitForFunction(() => window.__tomtom.environment().ready && window.__tomtom.state().tick > 60);

  const capture = await page.evaluate(async () => {
    const game = window.__tomtom;
    const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
    const gl = canvas.getContext("webgl2")!;
    const reset = gl.getExtension("WEBGL_lose_context")!;
    // The club camera stays fixed as the race goes on. The clubhouse and
    // slipway use a separate shadow map from the boats and the open water.
    const sample = document.createElement("canvas");
    sample.width = 96;
    sample.height = 54;
    const ctx = sample.getContext("2d")!;
    function brightness(y: number, x = 0, width = sample.width, height = 6) {
      const { data } = ctx.getImageData(x, y, width, height);
      let light = 0;
      for (let i = 0; i < data.length; i += 4) light += data[i] + data[i + 1] + data[i + 2];
      return light / (data.length * .75);
    }
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const result = [];
    for (let i = 0; i < 3; i++) {
      if (i > 0) {
        const lost = new Promise<void>(resolve => canvas.addEventListener("webglcontextlost", () => resolve(), { once: true }));
        const restored = new Promise<void>(resolve => canvas.addEventListener("webglcontextrestored", () => resolve(), { once: true }));
        reset.loseContext();
        await lost;
        // Restore only once the browser has handled the loss event.
        await new Promise(resolve => setTimeout(resolve, 100));
        reset.restoreContext();
        await restored;
      }
      // The race and its picture wait while the shaders are made again.
      for (const from = game.frames(); game.frames() < from + 6;) await frame();
      ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
      result.push({ sky: brightness(0), bank: brightness(23, 43, 14, 4), water: brightness(47), tick: game.state().tick });
    }
    return result;
  });

  const [first, ...restored] = capture;
  expect(first.sky).toBeGreaterThan(100);
  expect(first.water).toBeGreaterThan(40);
  for (const frame of restored) {
    expect(Math.abs(frame.sky - first.sky)).toBeLessThan(6);
    expect(Math.abs(frame.bank - first.bank)).toBeLessThan(6);
    expect(Math.abs(frame.water - first.water)).toBeLessThan(15);
    expect(frame.tick).toBeGreaterThan(first.tick);
  }
  await expect(page.locator("#scene")).toHaveCSS("opacity", "1");
  await expect(page.locator("#rigging")).toBeHidden();
  expect(clouds).toBe(1);
  expect(errors).toEqual([]);
});
