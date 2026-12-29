// "Choose your club": the list of places to sail from, with a chart of where each one is. Both players' menus use it.
import type { HarbourChart } from "./chart";
import { CLUBS, type Club } from "./clubs";
import { clubChart } from "./navigation";
import { savedClub } from "./selection";
import "./picker.css";

const byId = (id: string) => document.getElementById(id)!;

/** Names the sailor's club wherever the menu mentions it, or why it isn't the one she `wanted`. */
export function showClub(club: Club, wanted?: Club) {
  const label = byId("club-label");
  label.textContent = wanted ? `Couldn’t load ${wanted.name}` : "Your club";
  label.classList.toggle("missed", !!wanted);
  byId("current-club").textContent = club.name;
  byId("outing-club").textContent = club.name;
}

export function bindClubPicker(actions: {
  home(): Club;
  chart(): Promise<HarbourChart>;
  /**
   * Moves to a club. Answers with what to tell the sailor if it can't be done, and rejects if the harbour can't be
   * fetched. `wanted` turns false once she has gone back: nothing may change after that.
   */
  choose(club: Club, wanted: () => boolean): Promise<string | void>;
}) {
  const dialog = byId("clubs") as HTMLDialogElement;
  const open = byId("choose-club") as HTMLButtonElement;
  const list = byId("club-list"), confirm = byId("club-confirm") as HTMLButtonElement;
  const canvas = byId("club-chart") as HTMLCanvasElement;
  const chartStatus = byId("club-chart-status"), status = byId("club-status");
  let picked = actions.home();
  let chart: HarbourChart | undefined;
  let nearest: ReturnType<typeof clubChart> | undefined;
  let moving = false;
  /** Counts the moves asked for and given up, so that a late arrival knows it is no longer wanted. */
  let asked = 0;

  const buttons = CLUBS.map((club, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.club = club.id;
    button.style.setProperty("--flag", club.colour);
    const name = document.createElement("span"), water = document.createElement("small");
    name.textContent = club.name;
    water.textContent = club.water;
    button.append(name, water);
    button.onclick = () => show(i);
    list.append(button);
    return button;
  });

  function draw() {
    if (chart && dialog.open) nearest = clubChart(canvas, chart, picked);
  }
  new ResizeObserver(draw).observe(canvas);

  function show(i: number, focus = false) {
    if (moving) return;
    i = (i + CLUBS.length) % CLUBS.length;
    picked = CLUBS[i];
    buttons.forEach((button, j) => {
      button.setAttribute("aria-pressed", String(i === j));
      button.tabIndex = i === j ? 0 : -1;
    });
    if (focus) buttons[i].focus({ preventScroll: true });
    byId("club-water").textContent = picked.water;
    byId("club-name").textContent = picked.name;
    byId("club-story").textContent = picked.story;
    canvas.setAttribute("aria-label", `Sydney Harbour, north up, with a dot for each club. ${picked.name} is picked.`);
    status.textContent = "";
    // Last, as a longer story leaves less room for the list.
    buttons[i].scrollIntoView({ block: "nearest" });
    draw();
  }

  async function loadChart() {
    chartStatus.textContent = "Loading the chart…";
    chartStatus.hidden = false;
    try {
      chart = await actions.chart();
      chartStatus.hidden = true;
      draw();
    } catch (error) {
      console.warn("Unable to load the harbour chart", error);
      const again = document.createElement("button");
      again.type = "button";
      again.textContent = "Try again";
      again.onclick = () => void loadChart();
      chartStatus.replaceChildren("Couldn’t load the chart.", again);
    }
  }

  canvas.onclick = event => {
    const club = nearest?.(event.offsetX, event.offsetY);
    if (club) show(CLUBS.indexOf(club));
  };
  canvas.onpointermove = event => { canvas.style.cursor = nearest?.(event.offsetX, event.offsetY) ? "pointer" : ""; };

  const close = () => {
    asked++;
    moving = confirm.disabled = false;
    dialog.close();
    open.focus({ preventScroll: true });
  };
  open.onclick = () => {
    dialog.showModal();
    show(CLUBS.indexOf(actions.home()), true);
    if (!chart) void loadChart();
  };
  byId("clubs-back").onclick = close;

  async function finish() {
    if (moving) return;
    // The two differ on a visit that couldn't load her club: staying where she is then has to be saved as well.
    if (picked === actions.home() && picked === savedClub()) return close();
    const mine = ++asked, wanted = () => mine === asked;
    moving = confirm.disabled = true;
    status.textContent = `Heading to ${picked.name}…`;
    try {
      const refused = await actions.choose(picked, wanted);
      if (!wanted()) return;
      status.textContent = refused ?? "";
      if (refused === undefined && dialog.open) close();
    } catch (error) {
      console.warn("Unable to open Sydney Harbour", error);
      if (!wanted()) return;
      status.textContent = `Couldn’t load ${picked.name}. Check your connection, then try again.`;
    }
    moving = confirm.disabled = false;
  }
  confirm.onclick = () => void finish();
  dialog.oncancel = event => {
    event.preventDefault();
    close();
  };
  dialog.onkeydown = event => {
    // The helm's keys are not for this list.
    event.stopPropagation();
    if (event.altKey || event.metaKey || event.ctrlKey || !list.contains(event.target as Node)) return;
    const at = CLUBS.indexOf(picked);
    if (event.key === "ArrowDown" || event.key === "ArrowRight") show(at + 1, true);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") show(at - 1, true);
    else if (event.key === "Home") show(0, true);
    else if (event.key === "End") show(-1, true);
    else if (event.key === "Enter") void finish();
    else return;
    event.preventDefault();
  };
  showClub(picked);
}
