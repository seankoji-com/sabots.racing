import { Vector3, type Camera } from "three";
import { toWorld, windToward, type Quality } from "../render/frame";
import { radians } from "../sim/math";
import type { RaceState } from "../sim/race";
import { nearestParty } from "./party";
import { AudioEngine } from "./engine";
import { createListener, type SoundFrame } from "./harbour";
import { ROWING_LANES, rowingPose } from "../render/traffic";
import { mixRace, snapshot, type Mix, type Rowers } from "./mix";

const volumeKey = "tom-tom-audio-volume";
const muteKey = "tom-tom-audio-muted";
const defaultVolume = 0.75;

export function bindAudio(quality: Quality, race: () => RaceState) {
  const button = document.querySelector<HTMLButtonElement>("#speaker")!;
  const slider = document.querySelector<HTMLInputElement>("#volume")!;
  let volume = defaultVolume, muted = false, soft = false, covered = false;
  try {
    const saved = localStorage.getItem(volumeKey);
    if (saved?.trim() && Number.isFinite(Number(saved))) {
      volume = Math.max(0, Math.min(1, Number(saved)));
    }
    muted = localStorage.getItem(muteKey) === "true";
  } catch { /* Private browsing can disable storage. */ }
  let engine: AudioEngine | undefined;
  let heard = false; // the engine has been running at least once
  let audible = volume || defaultVolume;
  let audition: number | undefined;
  let pressedLocked: boolean | undefined;
  // Saved preferences say what is wanted; only the context says whether anything can be heard.
  const locked = () => engine?.context.state !== "running";
  let prev = snapshot(race());
  let levels: Partial<Mix["levels"] & { windPan: number }> = {};
  const cues: { tick: number; name: string }[] = [];
  const listen = createListener();
  const point = new Vector3();
  const right = new Vector3();
  // One slot per rival; the fleet size changes between learn and club races.
  const positions: { distance: number; pan: number }[] = [];
  const passing = { distance: 0, pan: 0 };
  const crews: Rowers[] = [];
  let cpuMs = 0, frames = 0;

  function syncVolume() {
    const off = muted || volume === 0 || locked();
    button.classList.toggle("silent", off);
    button.setAttribute("aria-pressed", String(muted || volume === 0));
    const action = muted ? "Unmute sound" : off ? "Turn on sound" : "Mute sound";
    button.setAttribute("aria-label", action);
    button.title = action + " (M)";
    slider.value = String(volume);
    engine?.setVolume(muted || covered ? 0 : soft && audition === undefined ? volume * 0.12 : volume);
  }
  syncVolume();
  function persist() {
    syncVolume();
    try {
      localStorage.setItem(volumeKey, String(volume));
      localStorage.setItem(muteKey, String(muted));
    } catch { /* Session controls still work. */ }
  }
  /** `wasLocked` is how things stood before this press, which may itself have just unlocked the audio. */
  function toggle(wasLocked: boolean) {
    if (muted || volume === 0) {
      muted = false;
      volume ||= audible;
      activate();
    } else if (wasLocked) return syncVolume(); // asked for sound: unlocking it was the whole job
    else muted = true;
    persist();
  }
  // Noted on the way down: the context can start running before the click arrives.
  button.addEventListener("pointerdown", () => { pressedLocked = locked(); });
  button.addEventListener("pointercancel", () => { pressedLocked = undefined; });
  button.addEventListener("blur", () => { pressedLocked = undefined; });
  button.addEventListener("keydown", e => {
    if (e.key === " ") e.stopPropagation();
    if ((e.key === " " || e.key === "Enter") && !e.repeat) pressedLocked = locked();
  });
  button.addEventListener("click", event => {
    // Controller clicks have no matching press and must ignore a cancelled drag.
    const wasLocked = event.isTrusted ? pressedLocked ?? locked() : locked();
    pressedLocked = undefined;
    activate();
    toggle(wasLocked);
  });
  slider.addEventListener("keydown", e => {
    if (e.key.startsWith("Arrow")) e.stopPropagation(); // native volume keys while the slider has focus
  });
  slider.addEventListener("pointerup", () => slider.blur());
  slider.addEventListener("input", () => {
    volume = slider.valueAsNumber;
    muted = false;
    activate();
    // Settings holds the mix down, so lift it for a moment to let the chosen level be heard.
    window.clearTimeout(audition);
    audition = window.setTimeout(() => { audition = undefined; syncVolume(); }, 1500);
    persist();
  });
  slider.addEventListener("change", () => { audible = slider.valueAsNumber || audible; });

  function resume() {
    if (!engine || document.hidden || engine.context.state === "running") return;
    void engine.context.resume().then(syncVolume, () => {});
  }
  function activate() {
    if (document.hidden || muted || !volume || covered) return;
    if (!engine) {
      engine = new AudioEngine(quality === "low");
      prev = snapshot(race()); // joining mid-race must not play earlier announcements
      engine.context.addEventListener("statechange", syncVolume); // unlocked, suspended or interrupted
      syncVolume();
    }
    resume();
  }
  // A touch only counts as the gesture that unlocks audio when the finger lifts.
  window.addEventListener("pointerdown", activate, { passive: true });
  window.addEventListener("pointerup", activate, { capture: true, passive: true });
  window.addEventListener("touchend", activate, { capture: true, passive: true });
  // Controllers can generate click alone. The speaker handles its own unlock before toggling.
  window.addEventListener("click", e => {
    if (!e.composedPath().includes(button)) activate();
  }, { capture: true, passive: true });
  window.addEventListener("keydown", e => {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    const wasLocked = locked();
    activate();
    if (e.key.toLowerCase() === "m" && !e.repeat) toggle(wasLocked);
  });
  // Back from another app, a call or the page cache: try at once, and failing that the next press does it.
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", () => {
    if (!engine) return;
    // Skip what happened while hidden, but keep the warnings' pauses: a horn cut off by hiding the tab resumes
    // with it, and must not be joined by a second one.
    const { hornFor, hornTick, shoutTicks } = prev;
    prev = { ...snapshot(race()), hornFor, hornTick, shoutTicks };
    if (document.hidden) void engine.context.suspend().then(syncVolume, () => {});
    else resume();
  });
  return {
    soften(paused: boolean, otherGame = false) {
      if (paused === soft && covered === otherGame) return;
      if (paused || otherGame) engine?.stereo.update(undefined,0);
      soft = paused;
      covered = otherGame;
      syncVolume();
    },
    reset() {
      prev = snapshot(race());
      levels = {};
      cues.length = 0;
      frames = cpuMs = 0;
      engine?.stopShots();
    },
    /** `rowing` is the scene time the rowing quads are drawn at, or null while they are not on the water. */
    update(camera: Camera, rowing: number | null = null, docked = false, frame?: SoundFrame) {
      if (!engine || document.hidden) return;
      if (engine.context.state !== "running") {
        // Still waiting for the browser to allow sound: what is missed meanwhile must not play later.
        if (!heard) prev = snapshot(race());
        return;
      }
      heard = true;
      const start = performance.now();
      const state = race();
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const heading = radians(state.boat.heading);
      toWorld(state.boat.x - 1.2 * Math.sin(heading), state.boat.z - 1.2 * Math.cos(heading), 0, point);
      const sternPan = point.sub(camera.position).normalize().dot(right);
      positions.length = state.rivals.length;
      for (const [i, boat] of state.rivals.entries()) {
        positions[i] ??= { distance: 0, pan: 0 };
        toWorld(boat.x, boat.z, 0, point).sub(camera.position);
        positions[i].distance = point.length();
        positions[i].pan = positions[i].distance ? point.dot(right) / positions[i].distance : 0;
      }
      // The passing powerboat, so its engine is heard on the side it comes from and louder as it nears.
      let traffic: typeof passing | null = null;
      if (state.pass) {
        toWorld(state.pass.x, state.pass.z, 0, point).sub(camera.position);
        passing.distance = point.length();
        passing.pan = passing.distance ? point.dot(right) / passing.distance : 0;
        traffic = passing;
      }
      // The two rowing quads, where ./render/traffic.ts draws them, so a crew is heard shouting from its own side.
      crews.length = 0;
      if (rowing !== null) {
        for (const lane of ROWING_LANES) {
          const pose = rowingPose(rowing, lane);
          toWorld(pose.x, pose.z, 0, point).sub(camera.position);
          const distance = point.length();
          crews.push({ ...pose, distance, pan: distance ? point.dot(right) / distance : 0 });
        }
      }
      // Direction the wind comes FROM, in Three space, against the listener's right ear.
      windToward(state.boat.from, point).negate();
      const windPan = point.dot(right);
      const starboardPan = right.x * Math.cos(heading) + right.z * Math.sin(heading);
      const harbour = frame && !docked ? listen(state, camera, right, frame) : undefined;
      const mix = mixRace(state, prev, positions, sternPan, windPan, traffic, crews, starboardPan, docked, harbour);
      prev = mix.next;
      levels = { ...mix.levels, windPan: mix.windPan };
      engine.update(mix);
      const party = frame && !docked && !soft && !covered && !muted && volume > 0 && state.mode === "sailing"
        ? nearestParty(frame, state.pass, camera.position, right) : undefined;
      engine.stereo.update(party, frame?.time ?? 0);
      for (const { tick, name } of mix.cues) cues.push({ tick, name });
      // Enough for a whole race round the river course, start horn included.
      if (cues.length > 2048) cues.splice(0, cues.length - 2048);
      cpuMs += performance.now() - start;
      frames++;
    },
    status: () => ({
      state: engine?.context.state ?? ("suspended" as const),
      levels: { ...levels }, cues: [...cues],
    }),
    cpuMs: () => frames ? cpuMs / frames : 0,
    capture: () => {
      if (!engine) throw new Error("Interact with the race before recording.");
      return engine.capture();
    },
  };
}
