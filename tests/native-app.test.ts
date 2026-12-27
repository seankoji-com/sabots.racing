import { describe, expect, it } from "vitest";
import { creditHref, hideUntilController, inNativeApp } from "../src/native-app";

const app = { protocol: "capacitor:" };
const web = { protocol: "https:" };

describe("iPad app adjustments", () => {
  it("recognises only the Capacitor page as the app", () => {
    expect(inNativeApp(app)).toBe(true);
    expect(inNativeApp(web)).toBe(false);
    expect(inNativeApp({ protocol: "http:" })).toBe(false);
  });

  it("sends bundled credit pages to the public site in the app", () => {
    expect(creditHref("credits.html", app)).toBe("https://tomtom.seankoji.com/credits.html");
    expect(creditHref("/credits.html", app)).toBe("https://tomtom.seankoji.com/credits.html");
  });

  it("leaves external and website links alone", () => {
    const osm = "https://www.openstreetmap.org/copyright";
    expect(creditHref(osm, app)).toBe(osm);
    expect(creditHref("credits.html", web)).toBe("credits.html");
  });

  it.each(["keydown", "gamepadconnected"])("hides Two players through touches until %s", (wake) => {
    const events = new EventTarget();
    const button = { hidden: false };
    hideUntilController(button, events);
    for (const touch of ["pointerdown", "touchstart", "click"]) events.dispatchEvent(new Event(touch));
    expect(button.hidden).toBe(true);
    events.dispatchEvent(new Event(wake));
    expect(button.hidden).toBe(false);
  });
});
