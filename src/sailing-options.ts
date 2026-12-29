import { storageKey } from "./clubhouse/profiles";
import type { Assistance } from "./sim/race";
import type { HarbourChart } from "./harbour/chart";
import { HOME } from "./harbour/clubs";
import { chartPreview } from "./harbour/navigation";
import { BREEZES } from "./harbour/weather";
import "./sailing-options.css";

const notes = {
  fun: "2-up · Tiller only. Your crew trims the sail.",
  club: "1-up · Tiller & mainsheet. Steady wind.",
  expert: "1-up · Tiller & mainsheet. Gusts, lulls and small wind shifts.",
};
export function sailingOptions(change: (level: Assistance) => void, free: (wind: number, from: number) => void,
    prepare: () => Promise<HarbourChart>, club = () => HOME) {
  const level = document.querySelector<HTMLSelectElement>("#assist")!;
  const settings = document.querySelector("#sailing-settings")!;
  const copy = level.parentElement!.cloneNode(true) as HTMLElement;
  const paused = copy.querySelector("select")!;
  paused.id = "paused-assist";
  settings.prepend(copy);
  const key = storageKey("tom-tom-help");
  const buttons = document.querySelectorAll<HTMLButtonElement>("#difficulty [data-level]");
  function sync(value: string | null): Assistance {
    // Easy, until the sailor chooses.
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
  async function load() {
    status.textContent = "Loading the harbour chart…";
    status.hidden = false;
    try {
      chart = await prepare();
      if (outing.open) chartPreview(canvas, chart, club());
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
  const resize = new ResizeObserver(() => { if (chart && outing.open) chartPreview(canvas, chart, club()); });
  document.querySelector("#free-open")!.addEventListener("click", () => {
    outing.showModal();
    resize.observe(canvas);
    if (!chart) void load();
  });
  outing.onclose = () => resize.disconnect();
  document.querySelector("#outing-back")!.addEventListener("click", () => outing.close());
  for (const button of winds) {
    button.onclick = () => {
      if (!chart) return;
      outing.close();
      free(Number(button.dataset.wind), from);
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
