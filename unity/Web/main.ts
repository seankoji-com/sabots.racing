// C# asks the fixed-step simulation for the next frame from Update.
// Only the camera maths, controls and simulation run here. No second render loop.
import { Object3D, Scene, Vector3 } from "three";
import { bindCouch } from "../../src/couch";
import { bindClubhouse, recordFinish, storageKey } from "../../src/clubhouse";
import { bindGamepad } from "../../src/gamepad";
import { bindSwipeGlance } from "../../src/swipe-glance";
import { bindTouchHelm } from "../../src/touch-helm";
import { savedClub } from "../../src/harbour/selection";
import { sailingOptions } from "../../src/sailing-options";
import { loadChart } from "../../src/harbour/load";
import { bindClubPicker } from "../../src/harbour/picker";
import { HOME } from "../../src/harbour/clubs";
import { saveClub } from "../../src/harbour/selection";
import { startAnalytics } from "../../src/analytics";
import { bindEngineChoice, giveUpOnUnity, handedOver, handOver, takeLaunch, type Launch } from "../../src/engine";
import { AutoSharp } from "../../src/render/auto-sharp";
import { Playback } from "../../src/replay/playback";
import { brief } from "../../src/briefing";
import { createConfetti } from "../../src/celebrate";
import { saveStars } from "../../src/stars";
import { courseSave, steadyWind } from "../../src/sim/boat";
import { bindAudio } from "../../src/audio/control";
import { bindBoatyard, savedBoat } from "../../src/boatyard";
import { bindLadder } from "../../src/challenges/ladder";
import { releaseHelm } from "../../src/challenges/runner";
import { CoachMemory, updateCoach } from "../../src/coach/rules";
import { bindVoice } from "../../src/coach/voice";
import { MomentLog } from "../../src/replay/moments";
import { bindReview } from "../../src/replay/review";
import { bindReviewMap, bindRouteCard } from "../../src/route/card";
import { RouteLog } from "../../src/route/log";
import { bindInputMode, bindKeyboard, bindTouch, controlNames, type InputSink } from "../../src/input";
import { bindFeelMode, spinHud, syncHud } from "../../src/hud";
import { ClearView } from "../../src/render/clear-view";
import { ChaseCamera, frameSabot, overheadView } from "../../src/render/camera";
import { bakedParties } from "../../src/sim/party";
import { loadEnvironment } from "../../src/render/environment/data";
import { lightingFor, parseTime, sailSun } from "../../src/render/environment/sun";
import { toWorld, type Quality } from "../../src/render/frame";
import { Glide } from "../../src/render/glide";
import { arrowTarget, createTargetArrow } from "../../src/render/target-arrow";
import { createSailGuide } from "../../src/render/sail-guide";
import type { BoatView } from "../../src/render/boat";
import { BLUR_KEY, blurChoice, easeShutter, shutterTravel } from "../../src/render/motion-blur";
import { QUALITY_KEY, ResolutionScaler, resolveQuality, resolveSharp, SHARP_KEY } from "../../src/render/scaler";
import { yawFor } from "../../src/render/frame";
import { ROWING_LANES, rowingPose } from "../../src/sim/rowers";
import { loadSeason, recordSeason, showTimeSheet } from "../../src/timesheet";
import {
  applyEvent, CLUB_RIVALS, createRace, LIVE_PHYSICS, racePlace, sailOnAfterRace, stepRace, TICK, type InputEvent, type RaceOptions, type RaceState,
} from "../../src/sim/race";
import { sailorGuide } from "../../src/sim/navigator";
import { wreckAge, wreckDuration } from "../../src/sim/wash";
import { wreckOrigin, wreckView } from "../../src/render/wreck";
import { smoothstep } from "../../src/render/sabot/dims";
import { fleetBoat, liveryKey, TOM_TOM, type FleetBoat } from "../../src/sim/fleet";
import { createSeries, restoreSeries, seriesWind, SERIES_WINDS } from "../../src/sim/series";
import { createCruise } from "../../src/cruise";
import { Packet } from "./packet";
import { personalBest } from "./ghost";
import { budgetRatio, startPlayer } from "./player";
import player from "virtual:unity-player";
import "../../src/rigging.css";

if (!handedOver()) startAnalytics();
const params = new URLSearchParams(location.search);
function saved(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* This session only. */ }
}
/** Low graphics, chosen in either player or picked for a small computer, is Fast in this one. */
const quality: Quality = resolveQuality(location.search, saved(QUALITY_KEY), false, navigator.hardwareConcurrency);
const PRESET_KEY = "tom-tom-unity-graphics";
const presets = ["balanced", "reference", "fast"];
let preset = Math.max(0, presets.indexOf(params.get("preset") ?? (quality === "low" ? "fast" : saved(PRESET_KEY) ?? "balanced")));
const graphics = document.querySelector<HTMLButtonElement>("#quality-toggle")!;
function graphicsLabel() { graphics.textContent = "Graphics: " + ["Balanced", "Full reflections", "Fast"][preset]; }
graphics.addEventListener("click", () => {
  preset = (preset + 1) % presets.length;
  save(PRESET_KEY, presets[preset]);
  save(QUALITY_KEY, presets[preset] === "fast" ? "low" : "high");
  graphicsLabel();
  fitPicture();
  showPaused();
});
graphicsLabel();
const timeOfDay = parseTime(params.get("time"));
const sun = lightingFor(timeOfDay).direction;
const daylight = document.querySelector<HTMLSelectElement>("#daylight select")!;
daylight.value = timeOfDay;
daylight.onchange = () => {
  const url = new URL(location.href);
  url.searchParams.set("time", daylight.value);
  location.assign(url);
};

const timeScale = Math.min(8, Math.max(1, Math.round(Number(params.get("timeScale")) || 1)));
const optionsPanel = document.querySelector<HTMLDialogElement>("#options")!;
let docked = true;
function showDock(show: boolean) {
  docked = show;
  document.body.classList.toggle("docked", show);
}
showDock(docked);
const canvas = document.getElementById("scene") as HTMLCanvasElement;
const resetEngineConfirm = bindEngineChoice("unity", () => docked);
const chase = new ChaseCamera(1);
const packet = new Packet();
/** The way ahead, seen through the player's own sail. */
const clearView = new ClearView();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let ladder: ReturnType<typeof bindLadder>;
let hudClock = Infinity, previous = -1, elapsed = 0, accumulator = 0;
let frames = 0, ready = false;
/** The part of a paused race to draw once more, so a change in Settings is seen behind it. */
let redraw = false;
const showPaused = () => { redraw = true; };
let rendered = { tick: 0, boats: 0, width: 0, height: 0, samples: 0, reflections: 0 };
const drawnAt = { x: 0, z: 0 };
let selected = savedBoat();
// Settle the sail and helm on a reach without advancing the player's race.
const showcase = createRace({ assistance: "fun", freeWind: 11 });
for (let i = 0; i < 120; i++) stepRace(showcase);
/** Then she sails slowly down the river for as long as the home screen is up. */
const cruise = createCruise(showcase);
let cruiseClock = 0;
let race: RaceState = createRace({ player: liveryKey(selected) });
/** Draws whatever is being sailed between its ticks, so it moves evenly at any display rate. */
const glide = new Glide();
let jump = true;
const review = bindReview(canvas, chase, () => restart(), () => {
  jump = true;
  hudClock = Infinity;
  sound.reset();
}, {
  see(state) {
    glide.note(state, [state.boat, ...state.rivals], state.pass);
  },
});
const displayedRace = (): RaceState => ladder?.run?.state ?? review.state ?? race;
const sound = bindAudio(quality, displayedRace);
const voice = bindVoice(document.querySelector("#voice")!);
const ghost = personalBest(document.querySelector("#ghost")!);
let coach = new CoachMemory();
let moments = new MomentLog(race);
/** Every boat's track through the race being sailed, for the finish card's map and the replay's corner map. */
let routeLog = new RouteLog();
/** The river's ground height, once the banks have loaded, so the route maps can draw them. */
let groundAt: ((x: number, z: number) => number) | undefined;
const routeCard = bindRouteCard(() => groundAt);
const resultCard = document.getElementById("result")!;
const reviewMap = bindReviewMap(() => groundAt);
const confetti = createConfetti(document.querySelector<HTMLCanvasElement>("#confetti")!);
/** The most skill stars earned on the course just raced, this race included; undefined for a scripted replay. */
let courseStars: number | undefined;
let paint = selected;
function showBoat(boat: FleetBoat) {
  paint = boat;
  canvas.setAttribute("aria-label", `${boat.name}, sail ${boat.sail}, sailing on the Lane Cove River`);
}
showBoat(selected);
/** Takes down where a sim step left the boats, for the picture to be drawn between steps. */
function noteSailed() {
  const run = ladder.run;
  if (run) glide.note(run.state, [run.state.boat, ...run.rivals], run.state.pass);
  else glide.note(race, [race.boat, ...race.rivals], race.pass);
}

// Pending events are applied when the sim reaches their tick (input for a tick applies before its step).
let pending: InputEvent[] = [];
let replaying = false;
let practice = false;
let finishTick = Infinity;
const sailing = sailingOptions(assistance => {
  if (!docked && !ladder.run && !review.state && !replaying && race.mode === "sailing") {
    pending.push({ type: "assist", assistance, tick: race.tick });
  }
}, // Unity draws the river only. The Three.js player sails the rest of the harbour.
  (freeWind, freeFrom, start) => handOver("three", { options: {
    startMode: "learn", freeWind, freeFrom,
    freeStart: { name: start.name, x: start.x, z: start.z, clubId: start.club?.id },
  } }), loadChart, savedClub);

// Keep scores and ghosts separate for each route and the pre-wash game. The sprint's moved to -31 with its own finish
// line; each number of laps and the long river course keep their own.
const bestKey = () => storageKey(courseSave(race.boat.course, "tom-tom-best-sprint-31", "tom-tom-best-river-30", "tom-tom-best-"));
// Results refer to rival slots, which depend on the player's boat.
const seriesKey = () => storageKey("tom-tom-club-series-river" + (selected === TOM_TOM ? "" : ":" + liveryKey(selected)));
function loadSeries() {
  try {
    return restoreSeries(JSON.parse(localStorage.getItem(seriesKey()) ?? "null"), CLUB_RIVALS + 1);
  } catch { return createSeries(); }
}
let best: number | null = null;
let clubSeries = loadSeries();
function loadTime() {
  try {
    const saved = Number(localStorage.getItem(bestKey()));
    return Number.isFinite(saved) && saved > 0 ? saved : null;
  } catch { return null; }
}

/** Options the current race was created with, so replays and the ghost re-simulate the same race. */
let raceOptions: RaceOptions = { player: liveryKey(selected) };

function speedKey() { return storageKey("tom-tom-speed-" + race.wind.speed); }
function saveSpeed() {
  if (!race.outing) return;
  try {
    const previous = Number(localStorage.getItem(speedKey())) || 0;
    if (race.outing.peak > previous) localStorage.setItem(speedKey(), String(race.outing.peak));
  } catch { /* The session best is still on the HUD. */ }
}
window.addEventListener("pagehide", saveSpeed);

function restart(script?: InputEvent[], options?: RaceOptions) {
  saveSpeed();
  if (ladder?.run || ladder?.menu) ladder.exit();
  showDock(false);
  optionsPanel.close();
  accumulator = 0;
  jump = true;
  hudClock = Infinity;
  review.close();
  const startMode = options?.startMode ?? race.startMode;
  const series = script ? { results: race.series?.results.slice(0, race.raceNumber - 1) ?? [] } : clubSeries;
  const player = options?.player === undefined ? selected : fleetBoat(options.player);
  const course = script || options ? options?.course : raceOptions.course;
  const riverCat = script ? options?.riverCat : !!course && Math.random() < 1 / 6;
  practice = false;
  finishTick = Infinity;
  const freeWind = options ? options.freeWind : raceOptions.freeWind;
  const freeFrom = options ? options.freeFrom : raceOptions.freeFrom;
  raceOptions = { assistance: script ? options?.assistance : sailing.assistance, freeWind, freeFrom, player: liveryKey(player), startMode, series: options?.series ?? series, course, riverCat, trafficRoll: script ? options?.trafficRoll : Math.random(),
    // A live race runs the fleet home after the sailor finishes, for the time sheet; scripted replays end as recorded.
    physics: script ? options?.physics : LIVE_PHYSICS, runOut: script ? options?.runOut : true, wrecks: script ? options?.wrecks : true,
    freshApproach: script ? options?.freshApproach : true };
  showBoat(player);
  race = createRace(raceOptions);
  if (race.outing) {
    try {
      const speed = Number(localStorage.getItem(speedKey()));
      if (Number.isFinite(speed) && speed > 0) race.outing.peak = speed;
    } catch { /* Session only. */ }
  }
  coach = new CoachMemory();
  moments = new MomentLog(race);
  routeLog = new RouteLog();
  confetti.clear();
  courseStars = undefined;
  best = loadTime();
  ghost.reset(race.boat.course);
  voice.clear();
  sound.reset();
  pending = [...(script ?? [])].sort((a, b) => a.tick - b.tick);
  replaying = script !== undefined;
  chase.reset(race.boat);
  recorded = [];
  noteSailed();
}

let recorded: InputEvent[] = [];
const inputSink: InputSink = {
  tick: () => ladder?.run?.state.tick ?? race.tick,
  push(event) {
    // Always let a glance go, even if a menu opened while Q or E was held.
    if ("key" in event && event.type === "up" && (event.key === "q" || event.key === "e")) chase.glance(event.key, false);
    if (docked || optionsPanel.open || ladder.menu || !frames) return;
    if ("key" in event && (event.key === "q" || event.key === "e") &&
        ladder.run?.challenge.id !== "wind-lab" && !review.state) {
      // Held, Q and E glance over the port or starboard side; held together they look astern.
      chase.glance(event.key, event.type === "down");
      hudClock = Infinity;
      return;
    }
    if (ladder.run) { ladder.run.input(event); return; }
    if (replaying || review.state || race.mode !== "sailing") return;
    pending.push(event);
  },
  restart() {
    // R makes the keyboard forget its held keys without releasing them, so drop any glance even if the restart is refused.
    chase.glance("q", false);
    chase.glance("e", false);
    if (docked || optionsPanel.open || ladder.menu) return;
    if (ladder.run) ladder.retry();
    else raceAgain();
  },
};
// Touch or keyboard mode: from the device, then whichever the sailor uses. `?touch=1` / `?touch=0` pins it.
bindInputMode(params.get("touch") === "1" ? true : params.get("touch") === "0" ? false : null);
bindKeyboard(inputSink);
bindTouch(inputSink);
ladder = bindLadder({
  player: () => selected,
  docked: () => docked,
  race: launchRace,
  instruments: bindFeelMode(), voice: voice.say,
  launched() {
    showDock(false);
    jump = true;
    viewChoice = null;
    review.close(); voice.clear(); sound.reset(); chase.reset(displayedRace().boat); hudClock = Infinity;
  },
  changed() {
    if (ladder.run) ladder.run.pause();
    else if (!replaying && !review.state) pending.push(...releaseHelm(race.held, pending, race.tick));
    voice.clear();
  },
  leave() {
    // Take the first resumed step before drawing the shared models again.
    accumulator = TICK;
    jump = true;
    sound.reset(); voice.clear(); chase.reset(race.boat); hudClock = Infinity;
  },
});
const couch = bindCouch();
bindClubhouse();
/** Inputs that hold the rudder at an angle (a stick, the touch tiller) let go of a key without centring the rudder. */
const analogueSink: InputSink = {
  ...inputSink,
  push: event => inputSink.push(event.type === "up" || event.type === "down" ? { ...event, analogue: true } : event),
};
/** A race or lesson is being sailed, with no menu, pause or replay in the way. */
const helmActive = () =>
  !docked && !optionsPanel.open && !ladder.menu && !review.state &&
  (ladder.run ? ladder.run.stars === null : !replaying && race.mode === "sailing" && !race.boat.finished);
bindGamepad(analogueSink, displayedRace, pause, helmActive);
bindTouchHelm(analogueSink, displayedRace, helmActive, () => ladder?.run?.lesson === true,
  () => ladder?.run?.coached === true);
bindSwipeGlance(canvas, degrees => { chase.swiped = degrees; hudClock = Infinity; }, helmActive);

/**
 * Coach lessons can be watched from above (heading and wind) or close behind (boom and sailor). Each step
 * suggests one until the player picks with O or the view button; the pick then holds for the run.
 */
let viewChoice: "overhead" | "close" | null = null;
const viewButton = document.querySelector<HTMLButtonElement>("#view-toggle")!;
function lessonView() {
  const run = ladder?.run;
  if (!run?.coached) return "close";
  return viewChoice ?? run.stepInfo?.view ?? "close";
}
function toggleView() {
  if (!ladder.run?.coached || ladder.menu) return;
  viewChoice = lessonView() === "overhead" ? "close" : "overhead";
  viewButton.blur();
}
viewButton.addEventListener("click", toggleView);
window.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.key.toLowerCase() !== "o" || optionsPanel.open) return;
  toggleView();
});

function launchRace(club: boolean) {
  const wind = club ? seriesWind(clubSeries.results.length === SERIES_WINDS.length ? createSeries() : clubSeries) : steadyWind;
  brief(wind, club, course => restart(undefined, { startMode: club ? "club" : "learn", course }));
}

// A phone held sideways has no room for the help under the settings: there it waits to be opened.
const help = optionsPanel.querySelector<HTMLDetailsElement>("#sail-help")!, helpPane = optionsPanel.querySelector<HTMLElement>(".options-scroll")!;
if (matchMedia("(max-height: 460px)").matches) help.open = false;
const cueMore = () => helpPane.classList.toggle("more", helpPane.scrollHeight - helpPane.scrollTop - helpPane.clientHeight > 40);
helpPane.addEventListener("scroll", cueMore, { passive: true });
help.addEventListener("toggle", cueMore);
new ResizeObserver(cueMore).observe(helpPane);

function pause() {
  if (optionsPanel.open || document.querySelector("#river-dialog[open]")) return;
  saveSpeed();
  if (ladder.run) ladder.run.pause();
  else if (!replaying && !review.state) pending.push(...releaseHelm(race.held, pending, race.tick));
  voice.clear();
  document.querySelector("#options-title")!.textContent = docked ? "Settings" : review.state ? "Replay paused" : "Sailing paused";
  document.querySelector("#resume")!.textContent = docked ? "Done" : review.state ? "Resume replay" : "Keep sailing";
  document.querySelector("#retry")!.textContent = ladder.run ? "Retry" : race.freeSail ? "Relaunch" : "Restart race";
  const courseMap = document.querySelector<HTMLElement>("#course-map")!;
  courseMap.hidden = docked || !!race.freeSail || !!ladder.run || !!review.state || race.boat.finished;
  document.querySelector<HTMLElement>("#skills")!.hidden = docked || !!review.state;
  daylight.parentElement!.hidden = !docked;
  sailing.pause(docked || (!ladder.run && !review.state && !replaying && race.mode === "sailing"));
  optionsPanel.showModal();
  cueMore();
}
function home() {
  restart(undefined, { startMode: "learn" });
  showDock(true);
  document.querySelector<HTMLButtonElement>("#sail")!.focus({ preventScroll: true });
}
const boatyard = bindBoatyard(selected, showBoat, boat => {
  selected = boat;
  clubSeries = loadSeries();
  home();
});
// Unity draws Lane Cove only. The Three.js player sails from the other clubs.
bindClubPicker({
  home: () => HOME,
  chart: loadChart,
  async choose(club, wanted) {
    if (club !== HOME) await loadChart();
    if (!wanted()) return;
    if (!saveClub(club)) return "Can’t change club. Allow storage on this device first.";
    if (club === HOME) return;
    handOver("three");
    // Until the page goes.
    return `Heading to ${club.name}…`;
  },
});
document.querySelector("#course-map")!.addEventListener("click", () => brief(race.wind, race.startMode === "club", undefined, race));
document.querySelector("#pause")!.addEventListener("click", pause);
document.querySelector("#settings")!.addEventListener("click", pause);
document.querySelector("#home")!.addEventListener("click", home);
document.querySelector("#finish-home")!.addEventListener("click", home);
document.querySelector("#sail")!.addEventListener("click", () => launchRace(false));
document.querySelector("#club")!.addEventListener("click", () => launchRace(true));
document.querySelector("#resume")!.addEventListener("click", () => optionsPanel.close());
document.querySelector("#retry")!.addEventListener("click", () => {
  optionsPanel.close();
  inputSink.restart();
});
optionsPanel.addEventListener("close", () => {
  resetEngineConfirm();
  // Give Space back to the helm on resume. Home and Settings keep their dock focus.
  document.querySelector<HTMLButtonElement>("#pause")!.blur();
});
window.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.key !== "Escape" || e.repeat || docked || optionsPanel.open || ladder.menu || ladder.run?.stars != null) return;
  if (race.mode === "finished" && !review.state && !ladder.run) return;
  e.preventDefault();
  if (review.state) return backToResults();
  pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !docked && !replaying && (ladder.run || review.state || race.mode === "sailing")) pause();
});

function step() {
  if (ladder.menu || ladder.run) { ladder.step(); return; }
  if (race.mode === "finished") {
    sailOnAfterRace(race);
    return;
  }
  while (pending.length && pending[0].tick <= race.tick) {
    const event = pending.shift()!;
    if (event.type === "assist") {
      coach = new CoachMemory();
      voice.clear();
    }
    applyEvent(race, event);
    recorded.push(event);
  }
  const boatWasRacing = !race.boat.finished;
  stepRace(race, TICK);
  if (race.freeSail) {
    recorded.length = 0;
    return;
  }
  moments.observe(race);
  routeLog.observe(race);
  const call = race.assistance === "expert" ? null : updateCoach(race, coach);
  if (call) voice.say(call.say);
  // Crossing the finish line is the moment to celebrate, wherever Tom Tom placed: more paper for a podium.
  if (boatWasRacing && race.boat.finished && race.boat.finishTime !== null) {
    finishTick = race.tick;
    const place = racePlace(race);
    confetti.burst(Math.round((place === 1 ? 70 : place <= 3 ? 44 : 26) * (quality === "low" ? 0.6 : 1)));
    // Scripted replays (the test hook) don't count towards the stars kept for a course.
    if (!replaying && !practice) {
      courseStars = saveStars(race.boat.course, race.startMode === "club", moments.stars(race).filter(star => star.earned).length);
    }
  }
  // Tom Tom crosses the finish. In a club race the race carries on while the fleet finishes,
  // so act on the moment of finishing, not on every tick afterwards.
  if (boatWasRacing && race.boat.finished && race.boat.finishTime !== null && race.startMode === "learn") {
    // The ghost and personal best are learn-mode races, which always start the same way.
    if (!practice && !replaying) ghost.save({ assistance: raceOptions.assistance, player: raceOptions.player, riverCat: race.riverCat, trafficRoll: race.trafficRoll, wrecks: race.wrecks, physics: race.physics, freshApproach: race.boat.freshApproach, finishTime: race.boat.finishTime, events: recorded });
    // Scripted replays (the test hook) don't count as Toby's personal best.
    if (!practice && !replaying && (best === null || race.boat.finishTime < best)) {
      best = race.boat.finishTime;
      try {
        localStorage.setItem(bestKey(), String(best));
      } catch {
        /* storage unavailable */
      }
    }
  }
  // stepRace may have just ended the race (TypeScript can't see that mutation, hence the widening).
  if ((race.mode as RaceState["mode"]) === "finished" && !practice && !replaying) {
    recordFinish(race);
    season = recordSeason(race);
    if (!race.series) return;
    clubSeries = race.series;
    try {
      localStorage.setItem(seriesKey(), JSON.stringify(clubSeries));
    } catch {
      /* Series still works for this session. */
    }
  }
}

const guide = document.querySelector<HTMLElement>("#guide")!;
// The distance tag lives in the existing HTML HUD. Its anchor is only used
// for projection, so it doesn't need a WebGL renderer.
const target = createTargetArrow(new Scene());
const sailGuide = createSailGuide();
/** Where the player's rig is drawn, which is all the sail guide asks of a boat. */
const rig = new Object3D();
rig.rotation.order = "YXZ";
const protest = document.querySelector<HTMLElement>("#protest")!;
protest.hidden = true;
const projected = new Vector3();
const protestText = document.querySelector<HTMLElement>("#protest-text")!;
function shout(words: string, age: number) {
  protest.hidden = false;
  protestText.textContent = words;
  protest.style.left = Math.max(14, Math.min(innerWidth - 66, (1 + projected.x) * innerWidth / 2)) + "px";
  protest.style.top = Math.max(48, (1 - projected.y) * innerHeight / 2 - 14) + "px";
  protest.style.opacity = String(Math.min(1, (1.65 - age) * 5));
}
const onScreen = () => projected.z >= 0 && projected.z <= 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1;

const blurButton = document.querySelector<HTMLButtonElement>("#blur-toggle")!;
let blurOn = blurChoice(saved(BLUR_KEY), quality, navigator.maxTouchPoints);
let shutter = 0;
function labelBlur() {
  blurButton.disabled = reducedMotion.matches;
  blurButton.setAttribute("aria-pressed", String(blurOn && !reducedMotion.matches));
  blurButton.textContent = reducedMotion.matches ? "Motion blur off (reduced motion)" : blurOn ? "Motion blur on" : "Motion blur off";
}
labelBlur();
reducedMotion.addEventListener("change", labelBlur);
blurButton.addEventListener("click", () => {
  if (reducedMotion.matches) return labelBlur();
  blurOn = !blurOn;
  save(BLUR_KEY, blurOn ? "1" : "0");
  labelBlur();
  showPaused();
});

// The picture is drawn at the size this computer keeps up with, and enlarged by the page. Sharp draws every pixel.
const sharpButton = document.querySelector<HTMLButtonElement>("#sharp-toggle")!;
const fixed = params.has("fixedDpr"), chosenSharp = resolveSharp(location.search, saved(SHARP_KEY), true);
/** Picks the picture until the sailor does, by trying a Sharp one and seeing whether frames still come on time. */
const AUTO_SHARP_KEY = "tom-tom-unity-sharp-auto";
let autoSharp = chosenSharp === null && !fixed && quality === "high" ? new AutoSharp(saved(AUTO_SHARP_KEY), false) : null;
let sharp = chosenSharp ?? autoSharp?.sharp ?? false;
const scaler = new ResolutionScaler({ quality, devicePixelRatio: window.devicePixelRatio, enabled: !fixed });
let resize = (_ratio: number) => {};
function fitPicture() {
  resize(budgetRatio(params, window.devicePixelRatio, innerWidth, innerHeight, sharp, presets[preset] === "fast") *
    (fixed || sharp ? 1 : scaler.pixelRatio / scaler.maxRatio));
}
function labelSharp() {
  sharpButton.textContent = sharp ? "Picture: Sharp" : "Picture: Smooth";
  sharpButton.setAttribute("aria-pressed", String(sharp));
  sharpButton.title = sharp
    ? "Every pixel is drawn. If sailing looks jerky, switch back to Smooth"
    : "Keeps sailing smooth. Sharp draws every pixel, for faster computers";
}
labelSharp();
/** After a pause or a change to what is drawn, the next few frames say nothing about how the graphics card is coping. */
function resetPacing() {
  scaler.resetWindow();
  autoSharp?.resetWindow();
}
function turnSharp(on: boolean) {
  sharp = on;
  labelSharp();
  resetPacing();
  fitPicture();
}
sharpButton.hidden = false;
sharpButton.addEventListener("click", () => {
  autoSharp = null;
  turnSharp(!sharp);
  save(SHARP_KEY, sharp ? "1" : "0");
  showPaused();
});
// A new size clears the picture, which a paused race would not otherwise draw again.
window.addEventListener("resize", () => {
  fitPicture();
  showPaused();
});

let parties: ReturnType<typeof bakedParties> = [];
const environment = loadEnvironment().then(data => {
  packet.setLand((x, z) => data.ground(x, z) > -.3);
  parties = bakedParties(data.manifest.yachts);
  groundAt = data.ground;
  ready = true;
});
function update(f: Float32Array) {
  const now = (window as Window & { __raceTime?: number }).__raceTime ?? performance.now();
  const dt = previous >= 0 ? Math.max(0, Math.min((now - previous) / 1000, .25)) : 0;
  previous = now;
  unasked = 0;
  const paused = optionsPanel.open || ladder.menu || ladder.run?.stars != null;
  sound.soften(paused && !docked, couch.isOpen);
  if (!ready || couch.isOpen) return 0;
  const aspect = canvas.clientWidth / Math.max(1,canvas.clientHeight);
  if (!aspect) return 0;
  if (chase.camera.aspect !== aspect) {
    chase.camera.aspect = aspect;
    chase.camera.updateProjectionMatrix();
  }
  if (optionsPanel.open && blurButton.disabled !== reducedMotion.matches) labelBlur();
  const preview = docked || boatyard.open;
  if (preview && (!frames || hudClock === Infinity)) {
    syncHud(race, best, { savedRaces: clubSeries.results.length, practice });
    hudClock = 0;
  }
  if (paused && !preview) {
    resetPacing();
    if (hudClock === Infinity) {
      syncHud(displayedRace(), best, { savedRaces: clubSeries.results.length, challenge: ladder.run, practice });
      hudClock = 0;
    }
    if (!redraw) return 0;
  } else if (!preview) {
    if (!sharp && scaler.sample(dt * 1000) !== null) fitPicture();
    const picked = autoSharp?.sample(dt * 1000, scaler.frameMs, scaler.pixelRatio < scaler.maxRatio, null) ?? null;
    if (picked !== null) {
      turnSharp(picked);
      save(AUTO_SHARP_KEY, picked ? "1" : "0");
    }
  }
  const still = paused && !preview;
  redraw = false;
  if (!still) elapsed += dt;
  if (still) { /* Drawn again just as it stands. */ }
  else if (review.state) review.advance(dt);
  else if (!docked) {
    // Club controls lock at the horn. Run out the fleet in a few seconds,
    // preserving every fixed step, placing and replay pose.
    // A wreck plays out in real time before the fleet is run out.
    const waiting = !ladder.run && race.mode === "sailing" && race.boat.finished && (wreckAge(race, race.boat) ?? Infinity) >= wreckDuration(race.boat);
    accumulator += waiting ? Math.min(dt * 15, 0.25) : dt * timeScale;
  }
  let simTicks = 0;
  // A key or tiller waiting on the next tick is sailed and drawn this frame, even if the screen came round a
  // moment before the tick was due; the time is paid back on the next one.
  const waitingInput = () => !simTicks && accumulator > 0 && !review.state && !docked && !replaying && !ladder.run && race.mode === "sailing" &&
    pending.length > 0 && pending[0].tick <= race.tick;
  while (!still && (accumulator >= TICK || waitingInput())) {
    step();
    noteSailed();
    accumulator -= TICK;
    simTicks++;
  }
  const shown = preview ? showcase : displayedRace();
  const twoUp = (preview ? sailing.assistance : shown.assistance) === "fun";
  if (preview) {
    // With reduced motion she stays where she is, and so does the water.
    cruiseClock = reducedMotion.matches ? 0 : cruiseClock + dt;
    while (cruiseClock >= TICK) {
      cruiseClock -= TICK;
      if (cruise.step()) jump = true;
      glide.note(showcase, [showcase.boat]);
    }
  }
  canvas.classList.toggle("fading", preview && cruise.ending);
  const rivals = preview ? [] : ladder.run?.rivals ?? shown.rivals;
  const boats = [shown.boat, ...rivals];
  // From here until it is drawn the race stands between its last two ticks; `drawnTick` is when, in ticks.
  const drawnTick = glide.place(shown, boats, preview ? cruiseClock / TICK : review.state ? review.fraction : Math.max(0, accumulator / TICK), shown.pass);
  const sceneTime = preview && reducedMotion.matches ? 0 : review.state ? drawnTick * TICK : elapsed;
  const heading = review.orbitHeading();
  const overhead = !preview && heading === undefined && lessonView() === "overhead";
  // The label also changes with touch controls, which drop the key name.
  const viewLabel = controlNames(overhead ? "Close view (O)" : "From above (O)");
  if (viewButton.textContent !== viewLabel) {
    viewButton.setAttribute("aria-pressed", String(overhead));
    viewButton.textContent = viewLabel;
  }
  if (preview) frameSabot(chase.camera,shown.boat);
  else if (heading === undefined) {
    const age = shown.boat.wreck ? Math.max(0,drawnTick-shown.boat.wreck.tick)*TICK : null;
    chase.update(age === null ? shown.boat : { ...shown.boat,...wreckView(shown.boat,age) },
      dt, rivals, ladder.run ? 0 : shown.countdown, {
      heave: packet.heightAt(shown.boat.x,shown.boat.z,sceneTime),
      gust: shown.boat.wind / shown.wind.speed,
      side: overhead ? 0 : Math.min(ladder.run ? 1.65 : 1.1, chase.camera.aspect * 1.7),
      close: sailing.close && !ladder.run,
      calm: reducedMotion.matches || overhead || !!shown.boat.wreck,
    });
    if (overhead) {
      const up = (ladder.run!.course.overheadUp === "heading" ? shown.boat.heading : shown.boat.from) + chase.viewOffset;
      overheadView(chase.camera, shown.boat, up);
    } else if (document.body.classList.contains("touch")) {
      // The same framing as ../../src/main.ts gives short screens with thumb controls on them.
      if (chase.camera.aspect < 1) {
        const compact = Math.max(0, Math.min(1, (765 - innerHeight) / 200));
        chase.camera.translateZ(1.35 * compact);
        chase.camera.translateY(-(!ladder.run && shown.assistance ? .2 : .67) * compact);
      } else if (ladder.run?.challenge.coached) {
        chase.camera.translateY(-.59 * Math.max(0, Math.min(1, (405 - innerHeight) / 85)));
      }
    }
    if (age !== null && !overhead) {
      const pull = Math.min(1,age/.7), camera = chase.camera;
      camera.translateZ(6*pull);
      camera.translateY(2.2*pull);
      camera.rotateX(-.06*pull);
      if (shown.boat.wreck?.kind === "RiverCat" && age > 1.9 && !reducedMotion.matches) {
        const {x,z} = wreckOrigin(shown.boat,age), push = shown.boat.wreck.push;
        const back = Math.max(0,4/camera.aspect-4), blend = smoothstep(1.9,4.6,age);
        const pan = 2*smoothstep(8,9.5,age)*(1-smoothstep(9.5,10.8,age));
        const before = camera.quaternion.clone();
        camera.position.lerp(new Vector3(x-push.x*back+push.z*2,2.45,-z+push.z*back+push.x*2),blend);
        camera.lookAt(x+push.x*7-push.z*pan,.56,-z-push.z*7-push.x*pan);
        camera.quaternion.slerp(before,1-blend);
      }
      if (!reducedMotion.matches && age < 1) {
        const shake = .22 * (1 - age);
        camera.rotateZ(.12 * shake * Math.sin(age * 71));
        camera.translateX(shake * Math.sin(age * 53));
        camera.translateY(shake * Math.sin(age * 61));
      }
    }
  }
  const lookingAhead = !preview && !review.state && heading === undefined && !overhead && !shown.boat.wreck && !shown.boat.recover && !shown.boat.finished;
  clearView.update(chase.camera.position, lookingAhead ? shown.boat : null, chase.viewOffset, dt, jump || preview);
  const racing = !shown.freeSail && !preview && !ladder.run && !shown.boat.finished && shown.mode === "sailing";
  chase.camera.updateMatrixWorld();
  target.update(racing ? arrowTarget(shown.boat) : null, chase.camera, sceneTime, shown.boat.phase ? shown.boat : undefined);
  const running = !preview && !shown.boat.finished && !shown.boat.recover && heading === undefined && shown.mode === "sailing";
  toWorld(shown.boat.x, shown.boat.z, 0, rig.position);
  rig.rotation.set(0, yawFor(shown.boat.heading), -shown.boat.heel * Math.PI / 180);
  sailGuide(shown, { rig } as unknown as BoatView, chase.camera, sceneTime, shown.countdown <= 0 || shown.boat.trimState === "drawing",
    running, !review.state && (!ladder.run?.lesson || ladder.run.index === 2));
  protest.hidden = true;
  for (const b of boats) {
    if (!b.impact?.glareAt || b.recover || preview || shown.mode !== "sailing") continue;
    const age = (drawnTick-b.impact.tick)*TICK;
    if (age < .15 || age > 1.65) continue;
    toWorld(b.x,b.z,1.38,projected).project(chase.camera);
    if (!onScreen()) continue;
    shout("Oi!", age);
    break;
  }
  // Rowers shout when the player bumps their quad.
  const bump = shown.boat.impact;
  if (protest.hidden && bump?.rower !== undefined && !preview && !ladder.run && shown.mode === "sailing" && !shown.boat.recover) {
    const age = (drawnTick - bump.tick) * TICK;
    if (age >= 0 && age <= 1.65) {
      const quad = rowingPose(drawnTick * TICK, ROWING_LANES[bump.rower]);
      toWorld(quad.x, quad.z, 1.35, projected).project(chase.camera);
      if (onScreen()) shout("Hey!", age);
    }
  }
  const route = racing ? sailorGuide(shown) : null;
  const line = route?.line;
  const finishing = racing && shown.boat.phase === 2 && !shown.sailors[0].penalty;
  const goal = ladder.run ? ladder.run.goal : shown.startMode === "learn" || finishing || shown.boat.phase === 1 ? route?.target : null;
  guide.hidden = true;
  if (!preview && (ladder.run || line) && goal && !shown.boat.finished && !review.state && !shown.boat.recover) {
    chase.camera.updateMatrixWorld();
    toWorld(goal.x, goal.z, line ? 0.56 : 0.95, projected).project(chase.camera);
    if (projected.z < 1 && projected.z > 0 && Math.abs(projected.x) < .95 && Math.abs(projected.y) < .68) {
      guide.hidden = false;
      if (guide.textContent !== (line ?? "")) guide.textContent = line ?? "";
      // Kept whole on the screen, and under the chevron where both stand over the same line.
      const half = guide.offsetWidth / 2 + 6;
      guide.style.left = Math.min(innerWidth - half, Math.max(half, (1 + projected.x) * innerWidth / 2)) + "px";
      guide.classList.toggle("under", line === "Start" || line === "Finish");
      guide.style.top = (50 - projected.y * 50) + "%";
    }
  }
  const moving = !preview && !overhead && heading === undefined && !shown.boat.wreck && !shown.boat.recover &&
    !shown.boat.finished && shown.mode === "sailing" && !shown.countdown;
  shutter = easeShutter(shutter, shutterTravel(moving ? shown.boat.speed : 0, blurOn, reducedMotion.matches), still ? 0 : dt);
  const ghostVisible = !race.freeSail && !preview && !ladder.run && !review.state && race.mode === "sailing" && race.startMode === "learn";
  const sunlight = sailSun(timeOfDay, preview || reducedMotion.matches ? 0 : drawnTick * TICK, sun);
  const version = packet.send(f, {
    state: shown, boats, selected: paint, twoUp, camera: chase.camera, preview,
    lesson: !!ladder.run, time: sceneTime, tick: drawnTick, preset, jump,
    dt, targets: preview ? undefined : ladder.run ?? shown.outing,
    showWind: running && !document.body.classList.contains("feel"), still: reducedMotion.matches,
    daylight: sunlight.blend, sun, shutter, ahead: clearView.ahead,
    goal: shown.boat.finished ? null : goal, line: finishing ? 2 : racing && shown.boat.phase === 0 ? 1 : 0,
    ghost: ghostVisible ? ghost.draw(race.tick) : undefined,
  });
  sound.update(chase.camera, !preview && !ladder.run ? drawnTick * TICK : null, docked, {
    moored: parties, time: sceneTime, heightAt: packet.sample, birds: packet.birds, bow: packet.bow, still: reducedMotion.matches,
  });
  jump = false;
  drawnAt.x = shown.boat.x;
  drawnAt.z = shown.boat.z;
  glide.restore();
  hudClock += dt;
  if (!preview) spinHud(shown);
  document.body.classList.toggle("underway", !ladder.run && !review.state && shown.boat.time > 12 && shown.countdown === 0);
  if (!preview && hudClock > 0.075) {
    syncHud(shown, best, {
      coachLine: coach.active?.say,
      debrief: shown.mode === "finished" ? { stars: moments.stars(race), ...moments.report(), bestStars: courseStars } : undefined, savedRaces: clubSeries.results.length, challenge: ladder.run, practice,
    });
    hudClock = 0;
    // The finish card's map starts sailing the race again the first time the card is up for this race.
    if (!resultCard.hidden && shown === race) routeCard.show(race, routeLog);
    else if (resultCard.hidden) routeCard.hide();
  }
  if (review.state) reviewMap.draw(review.state.tick);
  else reviewMap.close();
  return version;
}

document.querySelector("#practise")!.addEventListener("click", () => {
  if (!review.state) return;
  // Rebuild up to five seconds before the selected instant. Past inputs belong to
  // the new replay, but no held key or future input should steer for the sailor.
  const tick = Math.max(0, Math.min(finishTick, review.state.tick) - 5 * 60);
  const playback = new Playback(recorded, raceOptions);
  moments = new MomentLog(playback.state);
  routeLog = new RouteLog();
  while (playback.state.tick < tick && playback.state.mode === "sailing") {
    playback.step();
    moments.observe(playback.state);
    routeLog.observe(playback.state);
  }
  race = playback.state;
  recorded = recorded.filter(event => event.tick < race.tick);
  pending = releaseHelm(race.held, [], race.tick);
  practice = true;
  replaying = false;
  review.close();
  coach = new CoachMemory();
  courseStars = undefined;
  voice.clear();
  sound.reset();
  chase.reset(race.boat);
  jump = true;
  accumulator = 0;
  hudClock = Infinity;
});

function raceAgain() {
  if (race.mode === "finished" && race.startMode === "club") launchRace(true);
  else restart();
}
document.getElementById("again")!.addEventListener("click", raceAgain);
function backToResults() {
  review.close();
  sound.reset();
  chase.reset(race.boat);
  jump = true;
  hudClock = Infinity;
  resultCard.hidden = false;
  document.getElementById("watch")!.focus({ preventScroll: true });
}
document.getElementById("review-results")!.addEventListener("click", backToResults);
// The club's time sheet for the race just finished, and the season's pointscore beside it.
let season = loadSeason();
document.getElementById("sheet-open")!.addEventListener("click", () => showTimeSheet(race, season));
document.getElementById("watch")!.addEventListener("click", () => {
  // The replay opens back at the start line: the finish's paper should not fall over it.
  confetti.clear();
  jump = true;
  review.open(recorded, race.tick, moments.list(), moments.goTick, raceOptions);
  reviewMap.open(race, routeLog);
  hudClock = Infinity;
  voice.clear();
  sound.reset();
});

// Keep native slider, select and button keyboard operation while the helm is listening.
for (const control of document.querySelectorAll("#review, #voice, #ghost, #result")) {
  control.addEventListener("keydown", event => {
    const key = (event as KeyboardEvent).key;
    if (key === " " || (key.startsWith("Arrow") && (event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLInputElement))) event.stopPropagation();
  });
}
// The credit links open in a new tab. Give the keyboard back to the helm afterwards: a link left
// focused would be followed again by the next Enter.
for (const link of document.querySelectorAll<HTMLAnchorElement>("#credit a")) {
  link.addEventListener("click", () => link.blur());
}
const game = {
  quality, pixelRatio: () => rendered.width / Math.max(1, canvas.clientWidth),
  state: displayedRace, drawn: () => ({ ...drawnAt }), cameraHeading: () => chase.heading,
  replay: (events: InputEvent[], options: RaceOptions) => restart(events, options),
  frames: () => frames, environment: () => ({ ready: ready && frames > 0 }),
  liveries: () => ({ rivals: displayedRace().rivals.map(b => ({ name:b.entry?.fleet?.name, ready: rendered.boats >= displayedRace().rivals.length + 1 })) }),
  renderInfo: () => ({ ...rendered }), recorded: () => [...recorded], audio: sound.status, captureAudio: sound.capture,
  unity: () => ({ preset: presets[preset], ...rendered, version: "6000.7.1f1" }),
};
Object.assign(window, {
  tomTomUpdate: update,
  tomTomDrawn(tick: number, boats: number, width: number, height: number, samples: number, reflections: number) {
    frames++;
    rendered = { tick, boats, width, height, samples, reflections };
  },
  __tomtom: game,
});

// The menu is up and works while the player is fetched behind it. A race started before then waits on its first tick.
/** What the sailor is in the middle of, to pass on if Unity can't carry on with it. */
function underWay(): Omit<Launch, "engine"> | undefined {
  if (docked) return undefined;
  const sailed = race.tick && !replaying ? { events: recorded, tick: race.tick, practice } : undefined;
  // One of the ladder's games may have been opened from a race, which waits behind it.
  if (ladder.run) return { options: sailed ? raceOptions : {}, sailed, ladder: true };
  return { options: raceOptions, sailed };
}
const rigging = document.getElementById("rigging")!, riggingText = rigging.querySelector("p")!;
const classic = rigging.querySelector("button")!;
let loaded = 0, broken = false, waited = 0;
/** Page frames since Unity last asked for the race. It asks at every one, even in a pause, unless it has stopped for good. */
let unasked = 0;
const MOST_UNASKED = 300;
classic.addEventListener("click", () => giveUpOnUnity(underWay()));
function tend(now: number) {
  if (frames && ++unasked > MOST_UNASKED && !broken) {
    console.error("Unity has stopped");
    broken = true;
  }
  // Leave an open menu or the two-player game alone. The other player takes over once the sailor is back at the dock.
  if (broken && !couch.isOpen && (!docked || !document.querySelector("dialog[open]"))) return giveUpOnUnity(underWay());
  requestAnimationFrame(tend);
  if (frames) {
    if (rigged) return;
    rigged = true;
    rigging.hidden = true;
    setTimeout(() => still.remove(), 600);
    document.body.classList.remove("rigging");
    return;
  }
  sound.soften(false, couch.isOpen);
  const waiting = !docked && !ladder.menu || boatyard.open;
  if (!waiting) waited = now;
  rigging.hidden = !waiting;
  classic.hidden = docked || !!ladder.run || now - waited < 6000;
  const text = loaded < 1 ? `Rigging your boat… ${Math.floor(loaded * 100)}%` : "Nearly ready…";
  if (riggingText.textContent !== text) riggingText.textContent = text;
  if (hudClock === Infinity) {
    syncHud(displayedRace(), best, { savedRaces: clubSeries.results.length, challenge: ladder.run, practice });
    hudClock = 0;
  }
}
let rigged = false;
const still = new Image();
still.id = "river-still";
still.alt = "";
still.src = new URL(player.still[timeOfDay], document.baseURI).href;
canvas.after(still);
document.body.classList.add("rigging");
requestAnimationFrame(tend);

const launch = takeLaunch("unity");
if (launch) restart(undefined, launch.options);

startPlayer(canvas, {
  progress: share => { loaded = share; },
  // Starting it holds up the page for a moment. Don't do that to two people half way through a race.
  clear: async () => { while (couch.isOpen) await new Promise(done => setTimeout(done, 300)); },
}).then(async player => {
  resize = player.resize;
  fitPicture();
  await environment;
}).catch(error => {
  console.error("Unity could not start:", error);
  broken = true;
});
// A lost graphics card takes the Unity player with it. Three.js can start again on what is left.
canvas.addEventListener("webglcontextlost", () => { broken = true; });
