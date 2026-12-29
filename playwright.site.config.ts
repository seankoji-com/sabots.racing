// Browser tests for the website's own build, which carries the Unity player: npm run build:site && npm run test:site
import { defineConfig } from "@playwright/test";
import game from "./playwright.config";

const port = Number(process.env.PW_PORT ?? 4327), url = `http://127.0.0.1:${port}`;

export default defineConfig({
  ...game,
  testDir: "tests/site",
  fullyParallel: true,
  workers: 3,
  projects: [{ name: "site" }],
  use: { ...game.use, baseURL: url },
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    // The preview serves the packed Unity files as the website does.
    env: { TOMTOM_UNITY: "1" },
    url, reuseExistingServer: false, timeout: 60_000,
  },
});
