type Factory = (canvas: HTMLCanvasElement, options: Record<string, unknown>, progress: (fraction:number) => void) => Promise<unknown>;
declare const createUnityInstance: Factory;

// Choose the initial scene budget from the whole screen, because the dock uses
// only part of it. Text and controls always use the browser's native resolution.
export function drawingRatio(options: URLSearchParams, dpr: number, width: number, height: number) {
  if (options.has("fixedDpr")) return Math.min(2,Math.max(.5,Number(options.get("fixedDpr")) || 1));
  const native = Math.min(1.5,dpr || 1);
  if (options.get("sharp")==="1" || options.get("preset")==="reference") return native;
  const fast = options.get("preset")==="fast" || options.get("quality")==="low";
  const budget = fast ? 1280*720 : 1920*1080;
  return Math.max(.5,Math.min(native,Math.sqrt(budget/Math.max(1,width*height))));
}

export async function startPlayer(canvas: HTMLCanvasElement, environment: Promise<void>) {
  const paths = new URL("Build/engine", document.baseURI).href;
  const local = (window as Window & { tomTomBuild?: Record<string,string> }).tomTomBuild;
  const file = (ext: string) => local?.[ext] ?? paths + "." + ext;
  const status = document.createElement("div");
  status.setAttribute("role","status");
  status.style.cssText = "position:fixed;right:1.2rem;bottom:1.2rem;padding:.72rem 1.05rem;background:#073251;color:white;z-index:500;border-radius:.55rem;font:600 15px system-ui";
  status.textContent = "Rigging Tom Tom…";
  document.body.append(status);
  const dock = document.querySelector<HTMLElement>("#dock")!;
  dock.inert = true;
  try {
    const loader = document.createElement("script");
    loader.src = file("loader.js");
    const script = new Promise<void>((ok, fail) => {
      loader.onload = () => ok();
      loader.onerror = () => fail(Error("Could not load the Unity Web player"));
    });
    document.head.append(loader);
    await script;
    const options = new URLSearchParams(location.search);
    const ratio = drawingRatio(options,window.devicePixelRatio,window.innerWidth,window.innerHeight);
    const instance = await createUnityInstance(canvas, {
      dataUrl: file("data"), frameworkUrl: file("framework.js"), codeUrl: file("wasm"),
      companyName: "Tom Tom", productName: "Tom Tom", productVersion: "1.0",
      devicePixelRatio: ratio, matchWebGLToCanvasSize: true,
      webglContextAttributes: { stencil: true, antialias: true, alpha: false, powerPreference: "high-performance" },
      showBanner: (message: string, type: string) => {
        if (type === "error") console.error(message);
        else console.warn(message);
      },
    }, progress => { status.textContent = "Rigging Tom Tom · " + Math.round(progress * 100) + "%"; });
    await environment;
    if (!instance) throw Error("Player did not initialise");
    status.remove();
    dock.inert = false;
  } catch (error) {
    status.textContent = "Tom Tom couldn’t load. Reload the page to try again.";
    console.error(error);
  }
}
