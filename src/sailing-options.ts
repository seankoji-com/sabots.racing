import { storageKey } from "./clubhouse/profiles";
import type { Assistance } from "./sim/race";
import type { HarbourChart } from "./harbour/chart";
import type { Club } from "./harbour/clubs";
import { chartPreview, launches, type Launch } from "./harbour/navigation";
import { BREEZES } from "./harbour/weather";
import "./sailing-options.css";

const notes = {
  fun: "2-up · Tiller only. Your crew trims the sail.",
  club: "1-up · Tiller & mainsheet. Steady wind.",
  expert: "1-up · Tiller & mainsheet. Gusts, lulls and small wind shifts.",
};
export function sailingOptions(change: (level: Assistance) => void, free: (wind: number, from: number, start: Launch) => void,
    prepare: () => Promise<HarbourChart>, home: () => Club) {
  const level = document.querySelector<HTMLSelectElement>("#assist")!;
  const settings = document.querySelector("#sailing-settings")!;
  const copy = level.parentElement!.cloneNode(true) as HTMLElement;
  const paused = copy.querySelector("select")!;
  paused.id = "paused-assist";
  settings.prepend(copy);
  const key = storageKey("tom-tom-help");
  const buttons = document.querySelectorAll<HTMLButtonElement>("#difficulty [data-level]");
  function sync(value: string | null): Assistance {
    const next = value === "club" || value === "expert" ? value : "fun";
    level.value = paused.value = next;
    document.querySelector("#assist-note")!.textContent = notes[next];
    document.querySelector("#difficulty-note")!.textContent = notes[next];
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.level === next));
    return next;
  }
  let assistance = sync(null);
  try { assistance = sync(localStorage.getItem(key)); } catch { /* Session only. */ }
  function choose(value: string) {
    assistance = sync(value);
    try { localStorage.setItem(key, assistance); } catch { /* Session only. */ }
    change(assistance);
  }
  for (const control of [level, paused]) control.onchange = () => choose(control.value);
  for (const button of buttons) button.onclick = () => choose(button.dataset.level!);
  const outing = document.querySelector<HTMLDialogElement>("#outing")!;
  let from: number = BREEZES[0].from;
  const directions = outing.querySelector(".breezes")!;
  for (const breeze of BREEZES) {
    const button = document.createElement("button");
    button.textContent = breeze.name;
    button.setAttribute("aria-pressed", String(breeze.from === from));
    button.onclick = () => {
      from = breeze.from;
      for (const el of directions.querySelectorAll("button")) el.setAttribute("aria-pressed", String(el === button));
    };
    directions.append(button);
  }
  const status = outing.querySelector<HTMLElement>("#chart-status")!;
  const winds = outing.querySelectorAll<HTMLButtonElement>("button[data-wind]");
  const canvas = outing.querySelector("canvas")!;
  let chart: HarbourChart | undefined;
  const list = outing.querySelector<HTMLSelectElement>("#launch-site")!;
  for (const title of ["Clubs", "Landmarks"]) {
    const group = document.createElement("optgroup");
    group.label = title;
    for (const site of launches.filter(s => !!s.club === (title === "Clubs")).sort((a, b) => a.name.localeCompare(b.name))) {
      group.append(new Option(site.name, String(launches.indexOf(site))));
    }
    list.append(group);
  }
  let selected: Launch;
  function overview() {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    if (canvas.clientWidth < 330) return { x: 2700, z: -1350, span: 7800 };
    return aspect < 1.45
      ? { x: 3000, z: -750, span: 9600 }
      : { x: 3200, z: -1950, span: Math.max(13500, 5100 * aspect) };
  }
  let frame: ReturnType<typeof overview>;
  let exploring = false;
  let hit: ReturnType<typeof chartPreview> | undefined;
  function draw() {
    if (chart && outing.open && canvas.clientWidth) hit = chartPreview(canvas, chart, frame, selected);
  }
  function chooseStart(site: Launch, centre = false) {
    selected = site;
    list.value = String(launches.indexOf(site));
    if (centre) exploring = true;
    if (centre) frame = { x: site.x, z: site.z, span: Math.min(frame.span, 6500) };
    draw();
  }
  list.onchange = () => chooseStart(launches[Number(list.value)], true);
  function zoom(factor: number) {
    exploring = true;
    frame.span = Math.max(900, Math.min(36000, frame.span * factor));
    draw();
  }
  outing.querySelector<HTMLButtonElement>("#launch-in")!.onclick = () => zoom(.5);
  outing.querySelector<HTMLButtonElement>("#launch-out")!.onclick = () => zoom(2);
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    const start = { ...frame }, scale = frame.span / canvas.clientWidth;
    let dragged = false;
    canvas.onpointermove = move => {
      if (!canvas.hasPointerCapture(move.pointerId)) return;
      const dx = move.clientX - e.clientX, dy = move.clientY - e.clientY;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      exploring = dragged = true;
      frame.x = Math.min(12500, Math.max(-15500, start.x - dx * scale));
      frame.z = Math.min(8200, Math.max(-4600, start.z + dy * scale));
      draw();
    };
    canvas.onpointerup = up => {
      const site = !dragged && hit?.(up.offsetX, up.offsetY);
      if (site) chooseStart(site);
    };
  };
  async function load() {
    status.textContent = "Loading the harbour chart…";
    status.hidden = false;
    try {
      chart = await prepare();
      draw();
      status.hidden = true;
      for (const button of winds) button.disabled = false;
    } catch (error) {
      console.warn("Unable to open Sydney Harbour", error);
      const retry = document.createElement("button");
      retry.textContent = "Try again";
      retry.onclick = load;
      status.textContent = "Couldn’t load the harbour chart. ";
      status.append(retry);
    }
  }
  const resize = new ResizeObserver(() => {
    if (!exploring && outing.open) frame = overview();
    draw();
  });
  document.querySelector("#free-open")!.addEventListener("click", () => {
    outing.showModal();
    const club = launches.find(site => site.club === home())!;
    exploring = false;
    frame = overview();
    chooseStart(club);
    resize.observe(canvas);
    if (!chart) void load();
  });
  outing.onclose = () => resize.disconnect();
  document.querySelector("#outing-back")!.addEventListener("click", () => outing.close());
  for (const button of winds) {
    button.onclick = () => {
      if (!chart) return;
      outing.close();
      free(Number(button.dataset.wind), from, selected);
    };
  }
  const camera = document.querySelector<HTMLButtonElement>("#camera-choice")!;
  let close = false;
  camera.onclick = () => {
    close = !close;
    camera.textContent = close ? "Camera · Close" : "Camera · Chase";
  };
  const hud = document.querySelector<HTMLButtonElement>("#hud-choice")!;
  document.body.classList.add("simple");
  hud.onclick = () => {
    hud.textContent = document.body.classList.toggle("simple") ? "Display · Simple" : "Display · Full";
  };
  return { get assistance() { return assistance; }, get close() { return close; },
    pause(enabled: boolean) { copy.hidden = !enabled; } };
}
