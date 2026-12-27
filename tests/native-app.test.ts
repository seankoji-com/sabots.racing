import { afterEach, describe, expect, it, vi } from "vitest";
import { adaptForNativeApp, creditHref, hideUntilController, inNativeApp } from "../src/native-app";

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

  describe("on the page", () => {
    /** The page's own elements, as index.html has them, with only what adaptForNativeApp touches. */
    function open(protocol: string, pads: unknown[] = []) {
      const page = {
        "couch-open": { hidden: false }, "app-links": { hidden: true },
        link: { href: "privacy.html", getAttribute: () => "privacy.html" }, classes: new Set<string>(), window: new EventTarget(),
      };
      vi.stubGlobal("location", { protocol });
      vi.stubGlobal("window", page.window);
      vi.stubGlobal("navigator", { getGamepads: () => pads });
      vi.stubGlobal("document", {
        documentElement: { classList: page.classes },
        querySelectorAll: (selector: string) => selector.includes("#app-links a") ? [page.link] : [],
        getElementById: (id: "couch-open" | "app-links") => page[id],
      });
      adaptForNativeApp();
      return page;
    }
    afterEach(() => vi.unstubAllGlobals());

    it("changes nothing on the website", () => {
      const page = open("https:");
      expect(page["couch-open"].hidden).toBe(false);
      expect(page["app-links"].hidden).toBe(true);
      expect(page.link.href).toBe("privacy.html");
    });

    it("shows the privacy link and hides Two players in the app until a key wakes it", () => {
      const page = open("capacitor:", [null, null]);
      expect(page["app-links"].hidden).toBe(false);
      expect(page.link.href).toBe("https://tomtom.seankoji.com/privacy.html");
      expect(page["couch-open"].hidden).toBe(true);
      page.window.dispatchEvent(new Event("keydown"));
      expect(page["couch-open"].hidden).toBe(false);
    });

    it("keeps Two players when a gamepad connected while the game loaded", () => {
      expect(open("capacitor:", [null, { id: "pad" }])["couch-open"].hidden).toBe(false);
    });
  });
});
