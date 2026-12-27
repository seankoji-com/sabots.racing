// Adjustments for the iPad app, which runs this same build in a WKWebView served from
// capacitor://localhost (see docs/ipad.md). The website is unaffected.

const SITE = "https://tomtom.seankoji.com/";

/** True inside the iPad app. */
export function inNativeApp(loc: Pick<Location, "protocol"> = location): boolean {
  return loc.protocol === "capacitor:";
}

/** The page a link should open: Safari cannot open capacitor:// pages from the app. */
export function creditHref(href: string, loc: Pick<Location, "protocol"> = location): string {
  if (!inNativeApp(loc)) return href;
  const url = new URL(href, "capacitor://localhost/");
  return url.protocol === "capacitor:" ? new URL(url.pathname.replace(/^\//, ""), SITE).href : href;
}

/**
 * Hides the "Two players" button until there is something to steer with: that mode has no touch controls.
 * A key press shows it, and so does a gamepad, which the page only hears about once one of its buttons is pressed.
 */
export function hideUntilController(button: Pick<HTMLElement, "hidden">, events: EventTarget = window): void {
  button.hidden = true;
  const show = () => { button.hidden = false; };
  // Capturing, so a key that a dialog or slider keeps to itself still counts.
  for (const wake of ["keydown", "gamepadconnected"]) events.addEventListener(wake, show, { capture: true, once: true });
}

export function adaptForNativeApp(): void {
  if (!inNativeApp()) return;
  // A long press anywhere would otherwise select text or raise the iOS callout mid-race.
  document.documentElement.classList.add("native-app");
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#credit a, #app-links a")) {
    link.href = creditHref(link.getAttribute("href") ?? link.href);
  }
  document.getElementById("app-links")!.hidden = false;
  hideUntilController(document.getElementById("couch-open")!);
}
