// Which 3D player draws the river. Unity draws it for desktop browsers on the website. Three.js draws it everywhere else:
// phones and tablets, the iPad and Windows apps, Sydney Harbour, the art checks, and wherever Unity can't start.
import type { RaceOptions } from "./sim/race";

export type Engine = "unity" | "three";

/** True only in the website's build (TOMTOM_UNITY=1), which is the one that carries the Unity player. */
declare const __UNITY_PLAYER__: boolean | undefined;
export const HAS_UNITY = typeof __UNITY_PLAYER__ === "boolean" && __UNITY_PLAYER__;

/** The sailor's own choice in Settings. */
export const ENGINE_KEY = "tom-tom-engine";
/** Set for the rest of the visit once Unity has failed to start. */
const FAILED_KEY = "tom-tom-unity-failed";
/** What to sail as soon as the other player has loaded. */
const LAUNCH_KEY = "tom-tom-launch";

export interface Surroundings {
  search: string;
  saved: string | null;
  failed: boolean;
  launch: Launch | null;
  coarse: boolean;
  webgl2: boolean;
  /** Data Saver is on, or the connection is too slow for the bigger download. */
  spare: boolean;
}

/** Options only the Three.js player answers to: its art checks, benchmarks and tools. */
const THREE_ONLY = ["studio", "benchmark", "telemetry", "debugCam", "gpuTimer", "checkShaders", "liveries", "river", "sailor"];

/** Whether this device could use Unity at all, so whether Settings offers the choice. */
export const canChoose = ({ coarse, webgl2 }: Surroundings) => !coarse && webgl2;

export function chooseEngine(at: Surroundings): Engine {
  const params = new URLSearchParams(at.search);
  const asked = params.get("engine");
  if (asked === "three" || asked === "unity") return asked;
  if (at.launch?.engine) return at.launch.engine;
  if (!canChoose(at) || at.failed) return "three";
  if (THREE_ONLY.some(name => params.has(name) && params.get(name) !== "0")) return "three";
  if (at.saved === "three" || at.saved === "unity") return at.saved;
  return at.spare ? "three" : "unity";
}

/** A race or sail handed from one player to the other, across the page load between them. */
export interface Launch {
  engine: Engine;
  options: Pick<RaceOptions, "startMode" | "course" | "freeWind" | "freeFrom">;
}

function read(store: () => Storage, key: string) {
  try { return store().getItem(key); } catch { return null; }
}
function write(store: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
    return true;
  } catch { return false; }
}
const session = () => sessionStorage, local = () => localStorage;

export function parseLaunch(text: string | null): Launch | null {
  try {
    const launch = JSON.parse(text ?? "null") as Launch | null;
    return launch && (launch.engine === "three" || launch.engine === "unity") && typeof launch.options === "object" && launch.options
      ? launch : null;
  } catch { return null; }
}

export function surroundings(): Surroundings {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  let webgl2 = false;
  try {
    const probe = document.createElement("canvas").getContext("webgl2");
    webgl2 = !!probe;
    // Browsers allow only so many at once.
    probe?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* No WebGL at all. */ }
  return {
    search: location.search, saved: read(local, ENGINE_KEY), failed: read(session, FAILED_KEY) === "1",
    launch: parseLaunch(read(session, LAUNCH_KEY)),
    coarse: matchMedia("(pointer: coarse)").matches, webgl2,
    spare: !!connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? ""),
  };
}

/** What the last page left to be sailed here, once. */
export function takeLaunch(engine: Engine) {
  const launch = parseLaunch(read(session, LAUNCH_KEY));
  write(session, LAUNCH_KEY, null);
  return launch?.engine === engine ? launch.options : null;
}

function reload() {
  const url = new URL(location.href);
  url.searchParams.delete("engine");
  if (url.href === location.href) location.reload();
  else location.replace(url);
}

/** Loads the page again with the other player, to sail `options` there at once or else to open at the dock. */
export function handOver(engine: Engine, options?: Launch["options"]) {
  if (options && !write(session, LAUNCH_KEY, JSON.stringify({ engine, options }))) {
    // Without storage, at least arrive in the right player.
    const url = new URL(location.href);
    url.searchParams.set("engine", engine);
    location.assign(url);
    return;
  }
  reload();
}

/** Unity can't be used on this visit: carries on in Three.js, with whatever was waiting to be sailed. */
export function giveUpOnUnity(options?: Launch["options"]) {
  const noted = write(session, FAILED_KEY, "1");
  if (options || noted) return handOver("three", options);
  const url = new URL(location.href);
  url.searchParams.set("engine", "three");
  location.assign(url);
}

/** The choice in Settings. As with Graphics, it asks for a second press when a race would be lost. */
export function bindEngineChoice(engine: Engine, docked: () => boolean, at = surroundings()) {
  const button = document.querySelector<HTMLButtonElement>("#engine-toggle")!;
  button.hidden = !HAS_UNITY || !canChoose(at);
  const name = (which: Engine) => which === "unity" ? "New" : "Classic";
  const other: Engine = engine === "unity" ? "three" : "unity";
  let armed = false;
  const reset = () => {
    armed = false;
    button.textContent = "River: " + name(engine);
  };
  reset();
  button.title = engine === "unity" ? "Switch to the classic river, a smaller download" : "Switch to the new river, drawn with Unity";
  button.addEventListener("click", () => {
    if (!docked() && !armed) {
      armed = true;
      button.textContent = `Switch to ${name(other)}? (restarts)`;
      return;
    }
    write(session, FAILED_KEY, null);
    if (write(local, ENGINE_KEY, other)) return reload();
    const url = new URL(location.href);
    url.searchParams.set("engine", other);
    location.assign(url);
  });
  return reset;
}
