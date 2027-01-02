import { storageKey } from "../../src/clubhouse/profiles";
import { courseSave, type Course } from "../../src/sim/boat";
import { fleetBoat } from "../../src/sim/fleet";
import { ghostPlayback, loadBest, storeBest, type BestRace } from "../../src/ghost/record";

// The saved input stream is identical to the browser game's. Unity supplies the ghost material.
export function personalBest(button: HTMLButtonElement) {
  let enabled = true, key = "";
  let best: BestRace | null = null;
  let playback: ReturnType<typeof ghostPlayback> | undefined;
  function sync() {
    button.disabled = !playback;
    button.textContent = !playback ? "Ghost" : enabled ? "Ghost on" : "Ghost off";
    button.title = playback ? "Race your best time (G)" : "Finish a race to unlock your ghost";
    button.setAttribute("aria-pressed", String(!!playback && enabled));
  }
  function toggle() {
    if (!playback) return;
    enabled = !enabled;
    sync();
  }
  button.addEventListener("click", toggle);
  window.addEventListener("keydown", e => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && e.key.toLowerCase() === "g") toggle();
  });
  sync();
  return {
    reset(course: Course) {
      const next = storageKey(courseSave(course, "tom-tom-ghost-sprint-15-v10", "tom-tom-ghost-v9", "tom-tom-ghost-v1-"));
      if (!best || key !== next) best = loadBest(undefined, next);
      key = next;
      playback = best ? ghostPlayback(best, course) : undefined;
      sync();
    },
    save(record: BestRace) { best = storeBest(best, record, undefined, key); },
    draw(tick: number) {
      if (!playback || !best || !enabled) return;
      playback.seek(tick);
      if (playback.state.boat.finished) return;
      return { boat: playback.state.boat, entry: fleetBoat(best.player), twoUp: playback.state.assistance === "fun" };
    },
  };
}
