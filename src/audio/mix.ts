// RaceState is mutable. Retain scalar values to detect edges between renders.
import type { Boat } from "../sim/boat";
import { engineNote, type SoundField } from "./harbour";
import { bowContact, type Waterline } from "../render/water/encounter";
import { difference, radians, unit as unitHeading } from "../sim/math";
import { gustFactor } from "../sim/gusts";
import { sheetForWind } from "../sim/boat";
import { HULL_FLIGHT, inPathAhead, splashdown, type Pass } from "../sim/wash";
import { racePlace, TICK_RATE, type RaceState } from "../sim/race";

export type CueName = "countdown-pip" | "start-horn" | "finish-horn" | "rival-pip" |
  "warning-horn" | "preparatory-horn" | "one-minute-horn" | "recall-horn" |
  "hull-impact" | "buoy-impact" | "hull-slap" | "cloth-rustle" | "sail-fill" | "boom-crack" | "block-click" | "board-clunk" |
  "tiller-creak" | "capsize-splash" | "afloat-splash" | "wreck-crash" | "hull-landing" | "swimmer-splash" |
  "mark-chime" | "star-chime" | "fanfare-win" | "fanfare" | "gull" |
  "speedboat-horn" | "cruiser-horn" | "rivercat-horn" | "rowers-shout";
/** `pan`, when set, places the sound left (−1) to right (1) of the listener. */
export interface Cue { tick: number; name: CueName; strength: number; pan?: number; bird?: number }
export interface RivalPosition { pan: number; distance: number }
/** A rowing quad as heard from the camera: where it is and which way it heads (sim metres, compass degrees). */
export interface Rowers extends RivalPosition { x: number; z: number; heading: number }

/** Seconds before the horn that a learn start pips: ten to go, then every second of the last five. */
export const COUNTDOWN_PIPS = [10, 5, 4, 3, 2, 1];
/** Vary the silence between calls without depending on frame rate. */
const GULL_WINDOW = 15 * TICK_RATE;
/**
 * Each powerboat's horn, and the seconds before she sounds it again while a Sabot stays in her path: the
 * speedboat's quick beeps come round soonest, the ferry's long blast least often.
 */
const HORNS = {
  Speedboat: { cue: "speedboat-horn", every: 3 }, Cruiser: { cue: "cruiser-horn", every: 4 },
  RiverCat: { cue: "rivercat-horn", every: 6 },
} as const;
/** Seconds before a rowing crew shouts again, and the reach ahead of their bow (metres) that makes them shout. */
const SHOUT_EVERY = 4;
const SCULL_HALF = 6;
const SCULL_REACH = 10;
/** A horn or shout carries across the water: still heard far off, loudest close by. */
const carry = (distance: number, range: number) => 0.3 + 0.7 / (1 + (distance / range) ** 2);

/** A repeatable number from 0 to 1 for a whole number, so the same race always has the same gulls. */
function chance(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function snapshot(race: RaceState) {
  const b = race.boat;
  return {
    tick: race.tick, countdown: race.countdown, log: (race.logStart ?? 0) + race.log.length,
    sheet: b.sheet, boomSide: Math.sign(b.boom), trim: b.trimState,
    board: b.boardRaised, luffTicks: 0, recovering: b.recover > 0, steerAnchor: b.steer,
    rivalFinishes: race.rivals.map(r => r.finished), sheetTravel: 0, ropeRun: 0,
    waterline: undefined as Waterline | undefined, lastBird: -1,
    crossings: race.cleanCrossings, highlight: race.highlights?.until, cleanTacks: race.highlights?.cleanTacks ?? 0,
    /** The crossing whose horn sounded last and at which tick, and each rowing crew's last shout. */
    hornFor: null as Pass | null, hornTick: -Infinity, shoutTicks: [] as number[],
  };
}
type Snapshot = ReturnType<typeof snapshot>;
const unit = (value: number) => Math.max(0, Math.min(1, value));

/** How hard the sail is flogging, 0 to 1: more the closer she points to the wind, or the further the sheet is out. */
function flutter(b: Boat) {
  if (b.recover > 0 || b.finished) return 0;
  const off = Math.abs(difference(b.heading, b.from));
  if (b.trimState === "into wind") return 0.75 + 0.25 * unit((43 - off) / 30);
  return b.trimState === "flapping" ? 0.5 + 0.2 * unit((b.sheet - sheetForWind(off) - 0.13) / 0.25) : 0;
}

/** How much stronger the breeze a few boat lengths upwind is than the breeze here: a gust on its way. */
export function gustComing(race: RaceState) {
  const { boat, gusts } = race;
  if (!gusts) return 0;
  const to = unitHeading(boat.from), seconds = race.tick / TICK_RATE;
  return gustFactor(gusts, boat.x + to.x * 9, boat.z + to.z * 9, seconds) - gustFactor(gusts, boat.x, boat.z, seconds);
}

/**
 * `windPan` is where the wind comes from relative to the listener, −1 (left ear) … 1 (right ear),
 * so the wind is heard on the side it blows from — the "wind on your neck" cue for feel mode.
 * `traffic` is where the passing speedboat, cruiser or RiverCat is, so its engine is heard coming before its
 * wash arrives, and its horn from the same side. `rowers` are the rowing quads, which shout at a Sabot in their way.
 */
export function mixRace(
  race: RaceState, prev: Snapshot, positions: readonly RivalPosition[], sternPan = 0, windPan = 0,
  traffic: RivalPosition | null = null, rowers: readonly Rowers[] = [], starboardPan = 1, docked = false, harbour?: SoundField,
) {
  const b = race.boat;
  const next = snapshot(race);
  const cues: Cue[] = [];
  const cue = (name: CueName, strength = 1, tick = race.tick, pan?: number) => {
    cues.push(pan === undefined ? { tick, name, strength } : { tick, name, strength, pan: Math.max(-1, Math.min(1, pan)) * 0.85 });
  };
  const dt = Math.max(0, race.tick - prev.tick) / TICK_RATE;
  // The apparent *from* vector is true wind from + boat velocity (both in m/s).
  const trueWind = b.wind * 1852 / 3600;
  const angle = radians(b.heading - b.from);
  const apparent = Math.hypot(trueWind + b.speed * Math.cos(angle), b.speed * Math.sin(angle));
  const wind = unit(apparent / 7.5);
  const sailing = !docked && race.mode === "sailing" && !b.finished && b.recover <= 0;
  const speed = sailing ? unit(b.speed / 2.6) : 0;
  const luff = sailing ? flutter(b) : 0;
  const sheetDelta = sailing && !prev.recovering ? b.sheet - prev.sheet : 0;
  next.ropeRun = dt > 0 ? unit(sheetDelta / dt / 0.65) : prev.ropeRun;

  if (b.impact && b.impact.tick > prev.tick && b.impact.tick <= race.tick) {
    cue(b.impact.buoy === undefined ? "hull-impact" : "buoy-impact", b.impact.strength, b.impact.tick, harbour?.impactPan);
  }
  if (race.startMode === "learn") {
    for (const seconds of COUNTDOWN_PIPS) {
      if (prev.countdown > seconds && race.countdown <= seconds) {
        // The countdown moves in whole ticks, so round away the float error before placing the pip on its tick.
        cue("countdown-pip", 1, prev.tick + Math.round((prev.countdown - seconds) * TICK_RATE));
      }
    }
  }
  // Announcements retain the exact tick even when a frame spans several steps.
  let heardGybe = false, nearestWreck: Cue | undefined;
  const hitRowerTicks = new Map<number, number>();
  for (let i = Math.max(0, prev.log - (race.logStart ?? 0)); i < race.log.length; i++) {
    const entry = race.log[i];
    const { signal, tick } = entry;
    if (signal === "gybe" || signal === "crash-gybe") {
      if (entry.gybeBoat === 0) {
        cue("boom-crack", signal === "crash-gybe" ? 1.45 : 0.6 + 0.4 * b.sheetLoad, tick);
        heardGybe = true;
      }
    } else if (signal === "wreck") {
      // One splintering crash, even if the ferry sweeps up half the fleet.
      const at = entry.gybeBoat ? positions[entry.gybeBoat - 1] : traffic;
      const strength = entry.gybeBoat ? .76 / (1 + ((at?.distance ?? 25) / 24) ** 2) : 1;
      if (strength > (nearestWreck?.strength ?? .025)) nearestWreck = { name: "wreck-crash", tick, strength, pan: at?.pan };
    } else if (signal === "rower-hit") {
      const crew = entry.rower !== undefined ? rowers[entry.rower] : undefined;
      const strength = entry.gybeBoat === 0 ? 1 : crew ? carry(crew.distance, 25) : 0.45;
      cue("rowers-shout", strength, tick, crew?.pan);
      if (entry.rower !== undefined) hitRowerTicks.set(entry.rower, tick);
    }
    // A tack or a rounding is marked for the controller to feel; the sound of them is below and in the sail.
    else if (signal && signal !== "start" && signal !== "tack" && signal !== "mark") cue(`${signal}-horn`, 1, tick);
    else if (signal === "start" || entry.text.startsWith("Go!")) cue("start-horn", 1, tick);
    else if (entry.text === "Finished!") {
      cue("finish-horn", 1, tick);
      // The horn is the race officer's; the fanfare is Tom Tom's, and a win gets the longer one.
      cue(racePlace(race) === 1 ? "fanfare-win" : "fanfare", 1, tick);
    }
    // Only Tom Tom's own roundings and start are announced, so these are the sailor's rewards.
    else if (/^(Found |Gate \d!|Slalom complete!)/.test(entry.text) || entry.text.startsWith("All buoys") || /\brounded\./.test(entry.text)) cue("mark-chime", 1, tick);
    else if (entry.text.startsWith("Started!") && race.startTime !== null && race.startTime <= 1) cue("star-chime", 1, tick);
  }
  if (nearestWreck) cues.push(nearestWreck);
  // Let the sim time each landing. A pause mid-flight must also hold its sound.
  if (b.wreck) {
    const start = b.wreck.tick;
    const landing = (delay: number, name: CueName, force: number, pan: number) => {
      const tick = start + Math.ceil(delay * TICK_RATE);
      if (prev.tick < tick && tick <= race.tick && race.tick - tick < TICK_RATE / 4) cue(name, force, tick, pan);
    };
    // On the harbour the shot looks back at the ferry from open water.
    const side = b.wreck.ferrySweep === undefined ? .34 : -.34;
    landing(HULL_FLIGHT, "hull-landing", 1, 0);
    landing(splashdown(false), "swimmer-splash", .69, side);
    if (race.assistance === "fun") landing(splashdown(true), "swimmer-splash", .79, -side);
  }
  // A bow-first wash crossing earns a wash star in the finish card's logbook; let it be heard as it happens.
  if (next.cleanTacks > prev.cleanTacks && race.highlights) cue("star-chime", race.highlights.tacks.strength);
  else if (race.cleanCrossings > prev.crossings || (next.highlight && next.highlight !== prev.highlight)) cue("star-chime");
  race.rivals.forEach((rival, i) => {
    if (rival.finished && !prev.rivalFinishes[i]) cue("rival-pip");
  });
  // Favour a close bird flying across the view. Keep its index so the
  // stereo position can follow the wings all the way through a long cry.
  next.lastBird = prev.lastBird;
  const birds = harbour?.birds ?? [];
  const window = Math.floor(race.tick / GULL_WINDOW);
  const call = window * GULL_WINDOW + Math.round(TICK_RATE * (window ? 1 + chance(window) * 8 : 2.6));
  if (sailing && prev.tick < call && call <= race.tick && race.tick - call < TICK_RATE) {
    let caller = -1, score = 0;
    for (let i = 0; i < birds.length; i++) {
      const { distance, ahead } = birds[i];
      if (distance < 3.4 || distance > 55) continue;
      const weight = (1.2 + .54 * ahead + .35 * chance(window + i / 7)) / (8 + distance) * (prev.lastBird === i ? .51 : 1);
      if (weight > score) { caller = i; score = weight; }
    }
    if (caller >= 0) {
      const bird = birds[caller];
      next.lastBird = caller;
      cues.push({ name: "gull", tick: call, bird: caller, strength: carry(bird.distance, 21), pan: bird.pan * .92 });
    }
  }
  // A powerboat with a Sabot in her path ahead sounds her horn, and again while one stays there. Every Sabot
  // afloat counts, the rivals too; one wrecked is past warning.
  const afloat = [b, ...race.rivals].filter((sabot) => !sabot.wreck);
  next.hornFor = prev.hornFor;
  next.hornTick = prev.hornTick;
  const pass = race.mode === "sailing" ? race.pass : null;
  if (pass && traffic && afloat.some((sabot) => inPathAhead(pass, sabot))) {
    const horn = HORNS[pass.kind];
    // The pause is per crossing: the next powerboat warns at once, whoever sounded last.
    if (pass !== prev.hornFor || race.tick - prev.hornTick >= horn.every * TICK_RATE) {
      cue(horn.cue, carry(traffic.distance, 45), race.tick, traffic.pan);
      next.hornFor = pass;
      next.hornTick = race.tick;
    }
  }
  // The rowers have no horn: they shout.
  next.shoutTicks = rowers.map((crew, i) => {
    const hitTick = hitRowerTicks.get(i);
    const last = Math.max(prev.shoutTicks[i] ?? -Infinity, hitTick ?? -Infinity);
    if (hitTick !== undefined || race.mode !== "sailing" || race.tick - last < SHOUT_EVERY * TICK_RATE) return last;
    const bow = unitHeading(crew.heading);
    const inTheWay = afloat.some((sabot) => {
      const dx = sabot.x - crew.x, dz = sabot.z - crew.z;
      const ahead = dx * bow.x + dz * bow.z - SCULL_HALF;
      return ahead > 0 && ahead < SCULL_REACH && Math.abs(dx * bow.z - dz * bow.x) < 2.5;
    });
    if (!inTheWay) return last;
    cue("rowers-shout", carry(crew.distance, 25), race.tick, crew.pan);
    return race.tick;
  });
  if (next.recovering !== prev.recovering) cue(next.recovering ? "capsize-splash" : "afloat-splash");
  if (b.boardRaised !== prev.board) cue("board-clunk", b.boardRaised ? 0.7 : 1);
  next.boomSide ||= prev.boomSide;
  if (sailing && !prev.recovering) {
    if (b.trimState !== prev.trim) cue("cloth-rustle");
    // After a good flog the sail fills with a soft crack: the sound of a tack or a sheet-in coming right.
    if (b.trimState === "drawing" && prev.luffTicks >= 30) cue("sail-fill", 0.5 + 0.5 * b.sheetLoad);
    if (!heardGybe && prev.boomSide && prev.boomSide !== next.boomSide) cue("boom-crack", 0.6 + 0.4 * b.sheetLoad);
    // Accumulate actual sheet travel. Holding the key against the stop is silent.
    next.sheetTravel = sheetDelta > 0 ? 0 : prev.sheetTravel - sheetDelta;
    if (next.sheetTravel >= 0.032) {
      cue("block-click", 0.55 + 0.45 * b.sheetLoad);
      next.sheetTravel %= 0.032;
    }
    if (Math.abs(b.steer - prev.steerAnchor) >= 0.39) cue("tiller-creak", 0.4 + 0.6 * speed);
    else next.steerAnchor = prev.steerAnchor;
  }
  next.luffTicks = luff ? prev.luffTicks + (race.tick - prev.tick) : 0;
  const water = sailing && harbour ? harbour.frame.bow ?? bowContact(b, harbour.frame, prev.waterline) : undefined;
  next.waterline = water?.waterline;
  const load = water?.load ?? speed, climb = water?.climb ?? 0;
  const lowRail = Math.max(-1, Math.min(1, b.heel / 25 + (water?.rail ?? 0))) * starboardPan;
  if (water?.strength && !prev.recovering) cue("hull-slap", water.strength, race.tick, water.side * starboardPan);
  const motors = docked || race.mode !== "sailing" ? [] : !race.voyage && pass && traffic
    ? [engineNote(pass, b, traffic), ...(harbour?.motors ?? [])] : harbour?.motors ?? [];
  const sea = race.voyage?.sea;
  const seaNoise = sea ? .045 * Math.min(1, sea.fetch / 1800) + .09 * sea.swell : 0;
  const levels = {
    wind: 0.045 + 0.38 * wind * wind,
    wash: .34 * speed * load + .09 * climb + (sailing ? .055 * speed * unit(Math.abs(b.trimPitch ?? 0) / 8) : 0),
    wake: speed * (.15 + .17 * load) + (next.recovering ? .62 : 0), lap: .14 + seaNoise + .10 * climb,
    ripples: .16 + .13 * load + .05 * climb + (next.recovering ? 0.25 : 0),
    luff: 0.58 * luff, rope: 0.30 * next.ropeRun,
    creak: sailing ? 0.40 * unit((b.sheetLoad - 0.55) / 0.24) : 0,
    // A rudder held hard over at speed drags and hums.
    hum: sailing ? 0.22 * unit((Math.abs(b.steer) - 0.6) / 0.4) * unit((b.speed - 1.3) / 0.8) : 0,
    // The rush of a stronger breeze, heard from upwind just before it arrives.
    gust: sailing ? 0.3 * unit(gustComing(race) * 5) : 0,
    motor: motors[0]?.level ?? 0,
    bow: sailing || docked ? .073 + .46 * load + .13 * climb : 0,
  };
  // The dock previews a boat from the race, sometimes still at speed or capsized.
  // Keep only the breeze and water here, independent of that frozen state.
  if (docked) {
    cues.length = 0;
    Object.assign(levels, { wind: 0.11, lap: 0.21, ripples: 0.28, wake: 0, wash: 0, motor: 0, rope: 0 });
  }
  const rivals = docked ? [] : race.rivals.map((rival, i) => {
    const { pan, distance } = positions[i];
    const attenuation = race.mode === "sailing" && !rival.finished && !b.finished ? 0.35 / (1 + (distance / 7) ** 2) : 0;
    return { pan, distance, wash: 0.48 * unit(rival.speed / 2.6) * attenuation, luff: 0.58 * flutter(rival) * attenuation };
  });
  return {
    next, cues, levels, rivals, motors, birds, sternPan, lowRail,
    bowRate: .68 + .34 * speed + .19 * load + .08 * climb, windPan: Math.max(-1, Math.min(1, windPan)) * 0.75,
    windHz: docked ? 740 : 310 + 1850 * wind * wind, washHz: 1050 + speed * 1630 + load * 985 + 730 * climb,
    flutterHz: 6 + luff * 3 + wind * 3, clothHz: 650 + 1100 * luff,
    creakHz: 195 + 170 * b.sheetLoad, wakeHz: next.recovering ? 370 : 175 + speed * 150,
    motorHz: motors[0]?.hz ?? 104,
    motorPan: motors[0]?.pan ?? 0,
  };
}
export type Mix = ReturnType<typeof mixRace>;
