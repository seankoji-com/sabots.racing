import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { creditHref } from "../src/native-app";

// App Store Connect links to these two pages by URL, so they must keep their paths.
describe("App Store pages", () => {
  it("ships a privacy policy that says what the app and website collect", () => {
    const page = readFileSync("public/privacy.html", "utf8");
    expect(page).toContain("<title>sabots.racing: privacy policy</title>");
    expect(page).toContain("The iPad and Mac apps do not collect, sell or share any personal information");
    expect(page).toContain("uses Google Analytics to count page views");
    expect(page).toContain('href="support.html"');
  });

  it("ships a support page with a way to get help", () => {
    const page = readFileSync("public/support.html", "utf8");
    expect(page).toContain("<title>sabots.racing: support</title>");
    expect(page).toContain('<a href="mailto:tomtom@seankoji.com">sabots.racing support</a>');
    expect(page).toContain('href="https://github.com/seankoji-com/sabots.racing/issues"');
    expect(page).toContain('href="privacy.html"');
  });

  it("links the privacy policy and support from the app's Settings, hidden on the website", () => {
    const links = readFileSync("index.html", "utf8").match(/<p id="app-links" hidden>.*<\/p>/)?.[0];
    expect(links).toContain('href="privacy.html"');
    expect(links).toContain('href="support.html"');
    const app = { protocol: "capacitor:" };
    expect(creditHref("privacy.html", app)).toBe("https://sabots.racing/privacy.html");
    expect(creditHref("support.html", app)).toBe("https://sabots.racing/support.html");
  });
});
