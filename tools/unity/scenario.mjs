import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

// Replays include the exact floating-point states produced on the measuring host.
// Math functions can differ by a few ulps across CPU architectures.
export const replayDigest = ({events, options, track}) =>
  createHash("sha256").update(JSON.stringify([events, options, track])).digest("hex");

export function archiveRace(directory, race) {
  if (replayDigest(race) !== race.digest) throw Error("Invalid reference track");
  const path = resolve(directory,race.digest + ".json.gz");
  if (!existsSync(path)) writeFileSync(path,gzipSync(JSON.stringify(race)),{flag:"wx"});
}

export function loadRace(directory, digest) {
  if (!/^[0-9a-f]{64}$/.test(digest)) throw Error("Invalid reference name");
  const race = JSON.parse(gunzipSync(readFileSync(resolve(directory,digest + ".json.gz"))));
  if (digest !== race.digest || digest !== replayDigest(race)) throw Error("Reference track changed");
  return race;
}

// Run the live model, not the old saved ghost's start pose. Record key transitions once
// and feed them back to both games. Don't use elapsed wall time to drive a replay.
export async function scenario(id) {
  return liveRace(id,false);
}

// The longer helm test ends at the finish line. It needs only the key
// transitions and final result, so it doesn't retain a full fleet trace.
export async function completeHelm(id) {
  return liveRace(id,true);
}

async function liveRace(id,toFinish) {
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }, logLevel: "error",
  });
  try {
    const { RIVER_COURSE, SPRINT } = await vite.ssrLoadModule("/src/sim/boat.ts");
    const { createRace, stepRace, applyEvent, LIVE_PHYSICS, racePlace } = await vite.ssrLoadModule("/src/sim/race.ts");
    const { fleetInput } = await vite.ssrLoadModule("/src/sim/pilot.ts");
    const { TOM_TOM } = await vite.ssrLoadModule("/src/sim/fleet.ts");
    if (!["sprint", "fleet"].includes(id)) throw new Error("Use sprint or fleet");
    const options = {
      startMode: "learn", assistance: "fun", course: id === "fleet" ? RIVER_COURSE : SPRINT,
      physics: LIVE_PHYSICS, wrecks: true, trafficRoll: .35, riverCat: true,
    };
    const race = createRace(options), events = [], track = [];
    const numbers = [TOM_TOM.sail,...race.rivals.map(b=>b.entry.number)];
    const key = (key, held) => {
      if (held === race.held.has(key)) return;
      const event = { type: held ? "down" : "up", tick: race.tick, key };
      applyEvent(race, event);
      events.push(event);
    };
    const limit=60*(toFinish ? 1800 : 145);
    while (race.tick < limit && race.mode === "sailing") {
      const { boat, tick, countdown } = race;
      const turn = countdown > 0 ? (tick >= 35 && tick < 195 ? -1 : 0) : fleetInput(race, 0).turn;
      key("ArrowLeft", turn < -.17);
      key("ArrowRight", turn > .17);
      stepRace(race);
      if (toFinish) {
        if (boat.finished) break;
        continue;
      }
      track.push([boat.x, boat.z, boat.heading, boat.leg, boat.phase, race.rivals.length + 1,
        ...race.rivals.flatMap(b => [b.x, b.z, b.heading])]);
    }
    if (toFinish) {
      if (!race.boat.finished || race.boat.wreck || !race.boat.finishTime)
        throw Error("Recorded helm did not finish "+id+" at leg "+race.boat.leg);
      return { id, events, boats:numbers.length, tick:race.tick, finish:race.boat.finishTime, place:racePlace(race) };
    }
    const digest = replayDigest({events, options, track});
    return { id, events, options, expected: race.rivals.length + 1, track, digest, numbers };
  } finally {
    await vite.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const destination = resolve(".artifacts/unity-port/results");
  mkdirSync(destination,{recursive:true});
  for (const id of ["sprint","fleet"]) {
    const race = await scenario(id);
    archiveRace(destination,race);
    console.log(id,race.digest);
  }
}

export function checkTrack(frames, track) {
  for (const f of frames) {
    const ref = track[f.tick - 1];
    if (!ref || f.boats !== ref[5] || !Number.isFinite(f.camera) || f.rivals?.length !== ref.length-6 ||
        ![f.x, f.z, f.heading, f.leg, f.phase, f.boats, ...f.rivals]
          .every((value,i) => Number.isFinite(value) && Math.abs(value-ref[i]) <= 1e-5))
      throw new Error("Replay departed from the reference track at tick " + f.tick);
    // Glide renders between consecutive ticks. A reused frame or a second tick
    // of latency must not silently pass the state check above.
    for (const [component,i] of [["x",0],["z",1]]) {
      const prev = track[f.tick - 2]?.[i] ?? ref[i];
      const actual = f.drawn?.[component];
      if (!Number.isFinite(actual) || actual < Math.min(prev, ref[i])-1e-5 || actual > Math.max(prev, ref[i])+1e-5)
        throw new Error("Stale interpolated position at tick " + f.tick);
    }
  }
}
