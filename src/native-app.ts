// Adjustments for the iPad app, which runs this same build in a WKWebView served from
// capacitor://localhost (see docs/ipad.md). The website is unaffected.

const SITE = "https://tomtom.seankoji.com/";

/** True inside the iPad app. */
export function inNativeApp(loc: Pick<Location, "protocol"> = location): boolean {
  return loc.protocol === "capacitor:";
}

/** The page a link should open: no browser can open the app's capacitor:// pages. */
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

/** Fits the page to the iPad app, and shows the menu once `drawn` says the game has drawn a frame. */
export function adaptForNativeApp(drawn: () => boolean): void {
  if (!inNativeApp()) return;
  // A long press anywhere would otherwise select text or raise the iOS callout mid-race.
  document.documentElement.classList.add("native-app");
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#credit a, #app-links a")) {
    link.href = creditHref(link.getAttribute("href") ?? link.href);
  }
  document.getElementById("app-links")!.hidden = false;
  // A gamepad pressed while the game was loading has already connected, and won't say so again.
  if (!navigator.getGamepads?.().some(Boolean)) hideUntilController(document.getElementById("couch-open")!);
  // index.html set this before the first paint. If the first frame fails, it stays and the loading screen says so.
  const showMenu = () => {
    if (drawn()) document.documentElement.classList.remove("app-loading");
    else requestAnimationFrame(showMenu);
  };
  requestAnimationFrame(showMenu);
}
