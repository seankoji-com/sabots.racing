import { readFileSync } from "node:fs";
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
    function open(protocol: string, pads: unknown[] | null = []) {
      const page = {
        "couch-open": { hidden: false }, "app-links": { hidden: true },
        link: { href: "privacy.html", getAttribute: () => "privacy.html" }, classes: new Set(["app-loading"]), window: new EventTarget(),
        frames: [] as (() => void)[], drawn: false,
      };
      vi.stubGlobal("location", { protocol });
      vi.stubGlobal("window", page.window);
      vi.stubGlobal("navigator", pads ? { getGamepads: () => pads } : {});
      vi.stubGlobal("document", {
        documentElement: { classList: { add: (c: string) => page.classes.add(c), remove: (c: string) => page.classes.delete(c) } },
        querySelectorAll: (selector: string) => selector.includes("#app-links a") ? [page.link] : [],
        getElementById: (id: "couch-open" | "app-links") => page[id],
      });
      vi.stubGlobal("requestAnimationFrame", (draw: () => void) => page.frames.push(draw));
      adaptForNativeApp(() => page.drawn);
      return page;
    }
    afterEach(() => vi.unstubAllGlobals());

    it("changes nothing on the website", () => {
      const page = open("https:");
      expect(page["couch-open"].hidden).toBe(false);
      expect(page["app-links"].hidden).toBe(true);
      expect(page.link.href).toBe("privacy.html");
    });

    it("holds the menu back from the app's first paint until it is ready", () => {
      const html = readFileSync("index.html", "utf8");
      const early = html.match(/<script>([^<]*app-loading[^<]*)<\/script>/)!;
      expect(early.index).toBeLessThan(html.indexOf('rel="stylesheet"'));
      const setUpBy = (protocol: string) => {
        const classes = new Set<string>(), heard: string[] = [];
        const listen = (type: string) => heard.push(type);
        new Function("location", "document", "addEventListener", early[1])(
          { protocol }, { documentElement: { classList: classes }, addEventListener: listen }, listen);
        return [...classes, ...heard];
      };
      expect(setUpBy("https:")).toEqual([]);
      expect(setUpBy("capacitor:")).toEqual(["app-loading", "error", "unhandledrejection", "readystatechange"]);
      const page = open("capacitor:");
      page.frames.shift()!();
      expect([...page.classes]).toEqual(["app-loading", "native-app"]);
      page.drawn = true;
      page.frames.shift()!();
      expect([...page.classes]).toEqual(["native-app"]);
      // No browser here to load the page as the app: check that the game hides by this class and ends it.
      expect(readFileSync("src/game.css", "utf8")).toContain(".app-loading :is(#dock,#tools){visibility:hidden}");
      expect(readFileSync("src/main.ts", "utf8")).toMatch(/^adaptForNativeApp\(\(\) => frames > 1\);$/m);
    });

    it("shows the privacy link and hides Two players in the app until a key wakes it", () => {
      const page = open("capacitor:", [null, null]);
      expect(page["app-links"].hidden).toBe(false);
      expect(page.link.href).toBe("https://tomtom.seankoji.com/privacy.html");
      expect(page["couch-open"].hidden).toBe(true);
      page.window.dispatchEvent(new Event("keydown"));
      expect(page["couch-open"].hidden).toBe(false);
    });

    it("still opens the menu where the web view has no gamepad support", () => {
      const page = open("capacitor:", null);
      page.drawn = true;
      page.frames.shift()!();
      expect(page.classes.has("app-loading")).toBe(false);
      expect(page["couch-open"].hidden).toBe(true);
    });

    it("keeps Two players when a gamepad connected while the game loaded", () => {
      expect(open("capacitor:", [null, { id: "pad" }])["couch-open"].hidden).toBe(false);
    });
  });
});
