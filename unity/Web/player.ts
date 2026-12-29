// Fetches the Unity player while the menu is in use, then starts it on the page's canvas.
import player from "virtual:unity-player";

interface Instance { Module: { devicePixelRatio: number } }
type Factory = (canvas: HTMLCanvasElement, options: Record<string, unknown>, progress: (share: number) => void) => Promise<Instance>;

/** Longest to go without a byte before giving up, milliseconds. */
const STALLED = 30_000;

/**
 * Pixels drawn for each CSS pixel, from the whole window, as the dock uses only part of it. Text and controls always
 * have the screen's own.
 */
export function budgetRatio(options: URLSearchParams, dpr: number, width: number, height: number, sharp: boolean, fast: boolean) {
  if (options.has("fixedDpr")) return Math.min(2, Math.max(.5, Number(options.get("fixedDpr")) || 1));
  const native = Math.min(1.5, dpr || 1);
  if (sharp) return native;
  const budget = fast ? 1280 * 720 : 1920 * 1080;
  return Math.max(.5, Math.min(native, Math.sqrt(budget / Math.max(1, width * height))));
}

/** Reads a file to its end, which also leaves it in the browser's cache, and says how far it has got. */
async function download(url: string, read: (bytes: number) => void): Promise<Blob> {
  const stop = new AbortController();
  let timer = 0;
  const alive = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => stop.abort(new Error("Stopped arriving: " + url)), STALLED);
  };
  alive();
  try {
    const response = await fetch(url, { signal: stop.signal });
    if (!response.ok || !response.body) throw new Error(`${response.status} for ${url}`);
    const reader = response.body.getReader(), parts: Uint8Array<ArrayBuffer>[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      parts.push(value);
      read(value.byteLength);
    }
    return new Blob(parts);
  } finally { clearTimeout(timer); }
}

function runScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load " + src));
    document.head.append(script);
  });
}

export async function startPlayer(canvas: HTMLCanvasElement, { progress, clear }: {
  /** Told the share fetched so far, 0 to 1. */
  progress: (share: number) => void;
  /** Resolves once it is a good moment for the page to stop for a while. */
  clear: () => Promise<void>;
}) {
  const url = (file: string) => new URL(file, document.baseURI).href;
  let read = 0;
  const count = (bytes: number) => progress(Math.min(1, (read += bytes) / player.bytes));
  const [data] = await Promise.all([
    download(url(player.data), count), download(url(player.wasm), count), download(url(player.framework), count), runScript(url(player.loader)),
  ]);
  progress(1);
  await clear();
  const create = (window as unknown as { createUnityInstance: Factory }).createUnityInstance;
  const dataUrl = URL.createObjectURL(data);
  let failed: (error: Error) => void = () => {};
  const failure = new Promise<never>((_, reject) => { failed = reject; });
  // Unity would raise an alert over any error on the page, its own or not.
  const errorHandler = (message: string) => {
    console.error(message);
    return true;
  };
  const instance = await Promise.race([failure, create(canvas, {
    // The rest come by their own addresses, so that the browser can keep the compiled program for the next visit.
    dataUrl, codeUrl: url(player.wasm), frameworkUrl: url(player.framework),
    companyName: "sabots.racing", productName: "sabots.racing", productVersion: "1.0",
    devicePixelRatio: budgetRatio(new URLSearchParams(location.search), devicePixelRatio, innerWidth, innerHeight, false, false),
    matchWebGLToCanvasSize: true,
    webglContextAttributes: { stencil: true, antialias: true, alpha: false, powerPreference: "high-performance" },
    errorHandler,
    startupErrorHandler: (message: string) => {
      failed(new Error(message));
      return true;
    },
    showBanner: (message: string, type: string) => {
      if (type === "error") failed(new Error(message));
      else console.warn(message);
    },
  }, () => {})]);
  URL.revokeObjectURL(dataUrl);
  return { resize(ratio: number) { instance.Module.devicePixelRatio = ratio; } };
}
