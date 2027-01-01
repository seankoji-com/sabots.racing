import { Euler, type InstancedMesh, Matrix4, type Mesh, Quaternion, Scene as View, Vector3, type PerspectiveCamera } from "three";
import { raceStart, finishLine, finishPin, lineEnds, markPoint, type Boat } from "../../src/sim/boat";
import { FLEET, TOM_TOM, type FleetBoat } from "../../src/sim/fleet";
import { difference, unit, wrap, type Point } from "../../src/sim/math";
import { washAt, type Pass } from "../../src/sim/wash";
import { RIDGE } from "../../src/render/water/wash";
import { ROWING_LANES } from "../../src/sim/rowers";
import { castsShadows, TICK, type RaceState } from "../../src/sim/race";
import { GUST_RANGE, GUST_TILE, patchState, type PatchState } from "../../src/sim/gusts";
import { drawGusts, GUST_TEXELS } from "../../src/render/water/gust-map";
import { offset, type Target } from "../../src/challenges/course";
import { createWindArrows, WIND_ARROWS } from "../../src/render/wind-arrows";
import { createChop } from "../../src/render/water/surface";
import { bowContact, type BowContact } from "../../src/render/water/encounter";
import { createFish } from "../../src/render/fish";
import { beatWing, BIRDS, createFlock, gullFade, gullPose } from "../../src/render/gulls";
import { silverGull } from "../../src/render/silver-gull";
import { jellyfish } from "../../src/render/jellyfish";
import { createSculls } from "../../src/render/craft/sculls";
import { IMPACTS } from "../../src/render/water/fragment";
import type { SurfaceImpact } from "../../src/render/water";
import { toWorld } from "../../src/render/frame";
import { CREW, crewParts, JOINTS } from "./crew";
import { hullPose, wreckOrigin } from "../../src/render/wreck";
import { capsizeRoll, inWater } from "../../src/render/sabot/sailor-pose";

import { partyPass } from "../../src/sim/party";
import { Flight, flyOut } from "./flight";
import { Encounters } from "./encounters";

// Keep in sync with FleetFrame.cs. One view over WebAssembly memory is valid for
// one Update only, since the player can grow its heap afterwards.
export const VERSION = 13;
const BOATS = 22, STRIDE = 26, MARKS = 16;
const FIRST = 64, PINS = FIRST + BOATS * STRIDE;
const BURST = PINS + MARKS * 4, WIND = BURST + 3;
const PATCHES = WIND + 1 + WIND_ARROWS * 6;
const FISH = PATCHES + 2 + GUST_TEXELS ** 2;
const LIGHT = FISH + 10, BOW = LIGHT + 8, HITS = BOW + 4;
const FLOCK = HITS + 1 + IMPACTS * 6, RIBS = 29, GULL = 8 + RIBS * 4;
const JELLIES = FLOCK + 1 + BIRDS * GULL, BELLS = 16;
const QUADS = JELLIES + 1 + BELLS * 12, QUAD = 8 + CREW * JOINTS * 12;
/** Where the way ahead is written, x and north, for the player's sail. */
export const AHEAD = LIGHT + 5;
const VISITOR = QUADS + ROWING_LANES.length * QUAD;
export const PACKET_LENGTH = VISITOR + 7;
const degrees = 180 / Math.PI;
const entryIndex = new Map(FLEET.map((b,i) => [b.name, i]));
interface Scene {
  state: RaceState;
  boats: readonly Boat[];
  selected: FleetBoat;
  twoUp: boolean;
  camera: PerspectiveCamera;
  preview: boolean;
  lesson: boolean;
  targets?: { index: number; course: { targets: Target[]; buoy?: Point; buoys?: Point[] } };
  dt: number;
  showWind: boolean;
  still: boolean;
  time: number;
  tick: number;
  preset: number;
  daylight: number;
  /** Toward the sun, in Three space. */
  sun: { x: number; y: number; z: number };
  /** Motion blur: half the metres sailed while the shutter is open. */
  shutter?: number;
  /** Where the player looks past her own sail, as `ClearView.ahead`. */
  ahead?: { x: number; y: number };
  jump: boolean;
  goal?: Point | null;
  line: number;
  /** The best race: she carries the crew she was sailed with, whatever the level now. */
  ghost?: { boat: Boat; entry: FleetBoat; twoUp: boolean };
}

export class Packet {
  readonly chop = createChop("high");
  bow?: BowContact;
  private hull?: Boat;
  readonly sample = (x: number, z: number, t: number) => this.heightAt(x, z, t);
  // Reuse the original gust, waterline and lee calculations. Only the sampled
  // positions, strengths and phases cross into Unity's single wind mesh.
  readonly breeze = createWindArrows(new View());
  private readonly pond = new View();
  private readonly visitors = new Encounters();
  private readonly fish = createFish(this.pond);
  private readonly flight = new Flight();
  private readonly follow = createFlock();
  readonly birds: ReturnType<typeof gullPose>[] = [];
  private readonly ribs = silverGull().wings[0].ribs;
  private readonly drift = jellyfish(this.pond);
  private readonly bells = this.pond.getObjectByName("moon-jellies") as InstancedMesh;
  private readonly river = new View();
  private readonly row = createSculls(this.river);
  private readonly crew = crewParts(this.river);
  private readonly impacts: SurfaceImpact[] = [];
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly angles = new Euler(0, 0, 0, "YZX");
  private readonly size = new Vector3();
  private readonly placed = new Matrix4();
  private onWater = (_x:number,_z:number) => true;
  setLand(test:(x:number,z:number)=>boolean) {
    this.breeze.setLand(test);
    // The whole leap needs water under it.
    this.onWater = (x,z)=>!test(x,z) && !test(x+3,z) && !test(x-3,z) && !test(x,z+3) && !test(x,z-3);
  }
  private lastCourse?: Scene["targets"];
  private reached = 0;
  private burstAt = -Infinity;
  private bearing = NaN;
  private passage: Pass | null = null;
  private readonly slope = { fore: 0, side: 0 };
  private readonly patches: PatchState[] = [];

  private wash(x:number,z:number) {
    if (!this.passage) return 0;
    const h = washAt(this.passage,{x,z,heading:0})?.strength ?? 0;
    return RIDGE*h*h*(3-2*h);
  }

  // The chase camera reads the water before the next scene arrives, as in
  // the original. The hull and rudder then sample the current crossing.
  heightAt(x:number,z:number,time:number) {
    return this.chop.heightAt(x,z,time)+this.wash(x,z);
  }

  send(f: Float32Array, s: Scene) {
    if (f.length !== PACKET_LENGTH) throw Error("Wrong sabots.racing player version");
    const { state, camera, time, boats } = s, { wind } = state;
    const count = boats.length + (s.ghost ? 1 : 0);
    if (count > BOATS) throw Error("Too many boats in the race");
    f[0] = VERSION;
    f[1] = time;
    f[2] = camera.aspect;
    f[3] = s.preset;
    f[4] = camera.position.x;
    f[5] = camera.position.y;
    f[6] = -camera.position.z;
    const q = camera.quaternion;
    f[7] = -q.x;
    f[8] = -q.y;
    f[9] = q.z;
    f[10] = q.w;
    f[11] = camera.fov;
    f[12] = wind.from;
    f[13] = wind.speed;
    f[14] = count;
    f[16] = s.goal?.x ?? 0;
    f[17] = s.goal?.z ?? 0;
    f[18] = s.lesson && s.goal ? 1 : 0;
    const [port, starboard] = raceStart(state.boat.course).pins;
    f[19] = s.line;
    if (s.line) {
      const [a, b] = s.line === 2 ? lineEnds(finishLine(state.boat.course)) : [port, starboard];
      f[20] = a.x; f[21] = a.z; f[22] = b.x; f[23] = b.z;
    }
    const passage = s.preview || s.lesson ? null : state.pass;
    this.passage = passage ?? null;
    f[24] = !passage ? 0 : passage.kind === "RiverCat" ? 3 : passage.kind === "Cruiser" ? 2 : 1;
    // Low two bits select the hull. Bit 2 adds the party in its cockpit.
    if (passage && partyPass(passage)) f[24] += 4;
    if (passage) { f[25] = passage.x; f[26] = passage.z; f[27] = passage.heading; }
    f[28] = s.daylight;
    f[29] = +s.jump;
    f[30] = state.tick;
    f[31] = +s.preview;
    // Hold wave direction through small wind shifts, matching water.ts.
    const shift = difference(wind.from, this.bearing);
    if (!Number.isFinite(shift)) this.bearing = wind.from;
    else if (Math.abs(shift) > 8) this.bearing = wrap(wind.from - Math.sign(shift) * 8);
    const water = this.chop;
    water.setWind(this.bearing, wind.speed);
    water.centre.copy(camera.position);
    for (let i = 0; i < water.vectors.length; i++) {
      const v = water.vectors[i], k = 32 + i * 4;
      f[k] = v.x; f[k+1] = -v.y; f[k+2] = v.z; f[k+3] = water.phases[i] - time * v.w;
    }
    for (let i = 0; i < count; i++) {
      const ghost = i === boats.length;
      const b = ghost ? s.ghost!.boat : boats[i];
      const paint = ghost ? s.ghost!.entry : !i ? s.selected : b.entry?.fleet ?? TOM_TOM;
      const k = FIRST + STRIDE * i;
      const slope = water.slopeAt(b.x, b.z, b.heading, time, this.slope);
      if (passage) {
        const {x,z} = unit(b.heading);
        slope.fore += (this.wash(b.x+x*.9,b.z+z*.9)-this.wash(b.x-x*.9,b.z-z*.9))/1.8;
        slope.side += this.wash(b.x+z*.5,b.z-x*.5)-this.wash(b.x-z*.5,b.z+x*.5);
      }
      f[k] = b.x; f[k+1] = this.heightAt(b.x, b.z, time); f[k+2] = b.z;
      f[k+3] = b.heading;
      f[k+4] = b.recover > 0 ? capsizeRoll(b.heel, b.recover) : b.heel;
      f[k+5] = Math.max(-.08,Math.min(.08,slope.fore*.6))*degrees - (b.trimPitch ?? 0);
      f[k+6] = b.boom * degrees;
      f[k+7] = b.steer; f[k+8] = b.board; f[k+9] = b.speed;
      f[k+10] = b.weight; f[k+11] = b.fore;
      f[k+12] = b.tack === "port" ? -1 : 1;
      f[k+13] = b.trimState === "flapping" ? 1 : b.trimState === "into wind" ? -1 : 0;
      f[k+14] = entryIndex.get(paint.name) ?? 0;
      f[k+15] = +(ghost ? s.ghost!.twoUp : s.twoUp);
      f[k+16] = inWater(b.recover);
      f[k+17] = b.wreck ? s.still ? 60 : Math.max(0,s.tick-b.wreck.tick)*TICK : 0;
      f[k+18] = +ghost;
      const fill = Math.min(1,.25+.6*b.drive+.5*b.sheetLoad);
      f[k+19] = b.trimState === "tight" ? -fill : b.trimState === "flapping" ? .16 :
        b.trimState === "into wind" ? .06 : fill;
      f[k+25] = b.wreck ? b.wreck.kind === "RiverCat" ? 2 : 1 : 0;
      // The impact record replaces the sheet and wave slope only in a wreck.
      f[k+20] = b.sheet;
      f[k+21] = Math.max(-.07,Math.min(.07,slope.side*.6))*degrees;
      f[k+22] = b.wind/9;
      f[k+23] = b.from;
      if (b.wreck) {
        const age = f[k+17], impact = wreckOrigin(b,age);
        const pose = hullPose(age, Math.sign(b.wreck.spin) || 1, time);
        f[k+1] += pose.lift;
        f[k+4] = -pose.roll*degrees;
        f[k+5] = pose.pitch*degrees;
        f[k+20] = impact.x; f[k+21] = impact.z; f[k+22] = impact.heading;
        f[k+23] = b.wreck.push.x; f[k+24] = b.wreck.push.z;
      }
    }
    let markers = 0;
    const mark = (p: Point, kind: number) => {
      if (markers >= MARKS) throw Error("Too many course marks");
      const k = PINS + 4 * markers++;
      f[k] = p.x; f[k+1] = water.heightAt(p.x, p.z, time); f[k+2] = p.z; f[k+3] = kind;
    };
    // Free sail still has buoy collisions and rewards visiting all four marks.
    // Its yellow practice gates are additional targets, not replacements.
    if (!s.preview && !s.lesson) {
      mark(port, 0); mark(starboard, 0);
      const course = state.boat.course;
      course.marks.forEach((m,i) => mark(markPoint(m), i+1));
      const pin = finishPin(course);
      if (pin) mark(pin, -1);
    }
    const run = s.targets;
    if (run !== this.lastCourse || s.jump) {
      this.lastCourse = run;
      this.reached = run?.index ?? 0;
      this.burstAt = -Infinity;
    }
    if (run) {
      const { targets, buoy, buoys } = run.course;
      // Keep positive numbers exclusively for numbered race marks.
      if (buoy) mark(buoy, -12);
      for (const next of buoys ?? []) mark(next, -13);
      if (run.index > this.reached) {
        const point = targets[run.index - 1];
        if (point) { f[BURST] = point.x; f[BURST+1] = point.z; this.burstAt = time; }
        this.reached = run.index;
      }
      for (let i = run.index; i < targets.length; i++) {
        const t = targets[i], later = +(i !== run.index);
        if (t.kind === "ball") mark(t, -8 - later);
        else if (t.kind === "cap") mark(t, -10 - later);
        else if (t.halfWidth) {
          mark(offset(t, t.heading + 90, -t.halfWidth), -6 - later);
          mark(offset(t, t.heading + 90,  t.halfWidth), -6 - later);
        } else mark(t, -12);
      }
    }
    f[BURST+2] = time - this.burstAt < .85 ? time - this.burstAt : 0;
    f[15] = markers;
    this.breeze.update({ time, camera, boats, wind, dt:s.dt, gusts:state.gusts,
      raceSeconds:s.tick*TICK, lees:!s.lesson && castsShadows(state) },s.showWind,s.still);
    const mesh = this.breeze.mesh;
    f[WIND] = mesh.visible ? mesh.count : 0;
    if (mesh.visible) {
      const m = mesh.instanceMatrix.array, c = mesh.instanceColor!.array;
      for (let i = 0; i < mesh.count; i++) {
        const k = WIND + 1 + i * 6;
        f[k] = m[i*16+12]; f[k+1] = -m[i*16+14];
        f[k+2] = Math.hypot(m[16*i], m[16*i+2]);
        f[k+3] = c[3*i]; f[k+4] = c[3*i+1]; f[k+5] = c[3*i+2];
      }
    }
    // A single 64×64 repeating field for both the visible breeze and the
    // corresponding patches of darker water, using the sailing simulation clock.
    const gusts = !s.preview && state.gusts;
    f[PATCHES] = gusts ? GUST_RANGE : 0;
    f[PATCHES+1] = GUST_TILE;
    if (gusts) drawGusts(patchState(gusts,s.tick*TICK,this.patches),f.subarray(PATCHES+2,FISH));
    f[LIGHT] = s.sun.x; f[LIGHT+1] = s.sun.y; f[LIGHT+2] = -s.sun.z;
    const way = unit(state.boat.heading), travel = s.shutter ?? 0;
    f[LIGHT+3] = way.x * travel; f[LIGHT+4] = way.z * travel;
    f[AHEAD] = s.ahead?.x ?? 0; f[AHEAD+1] = -(s.ahead?.y ?? 0);
    f[LIGHT+7] = +s.still;
    // The exact same contact drives the drops crossing the lens and the
    // splash at the ear. Preserve its launch time for the full parabola.
    const own = boats[0], previous = this.hull === own && !s.jump ? this.bow?.waterline : undefined;
    this.hull = own;
    this.bow = s.preview || own.wreck || own.recover > 0 ? undefined :
      bowContact(own, { time, heightAt: this.sample }, previous);
    const hit = this.bow?.waterline;
    f[BOW] = this.bow?.load ?? 0;
    f[BOW+1] = this.bow?.rail ?? 0;
    f[BOW+2] = s.still ? 0 : hit?.impulse ?? 0;
    f[BOW+3] = hit?.impulse ? Math.min(1, time - hit.lastBreak) : 1;
    this.visitors.write(f, VISITOR, time, !s.preview && !s.still && !s.lesson && !own.wreck && own.recover <= 0,
      s.jump, boats, this.onWater, this.sample, this.impacts);
    this.wildlife(f, s);
    this.quads(f, s);
    const hits = this.impacts;
    f[HITS] = Math.min(IMPACTS, hits.length);
    for (let i = 0; i < f[HITS]; i++) {
      const hit = hits[i], k = HITS + 1 + 6 * i;
      f[k] = hit.x; f[k+1] = hit.z; f[k+2] = hit.radius; f[k+3] = hit.strength; f[k+4] = hit.spray;
      f[k+5] = this.heightAt(hit.x, hit.z, time);
    }
    hits.length = 0;
    return VERSION;
  }

  /** The leaping fish, the gulls overhead and the jellyfish under the keel. */
  private wildlife(f: Float32Array, { state: { boat }, camera, time, dt, preview, lesson, still, daylight, boats, jump }: Scene) {
    const height = (x: number, z: number, t: number) => this.heightAt(x, z, t);
    this.fish.update(time, boat, !preview && !still, this.onWater, this.impacts, height);
    const fish = this.pond.getObjectByName("fish") as Mesh;
    f[FISH] = +fish.visible;
    if (fish.visible) {
      f[FISH+1] = fish.position.x; f[FISH+2] = fish.position.y; f[FISH+3] = -fish.position.z;
      const q = fish.quaternion;
      f[FISH+4] = -q.x; f[FISH+5] = -q.y; f[FISH+6] = q.z; f[FISH+7] = q.w;
      const [beat, sway] = fish.morphTargetInfluences!;
      f[FISH+8] = beat; f[FISH+9] = sway;
    }

    const flying = !preview && !still;
    if (!flying || jump) this.flight.reset();
    f[FLOCK] = flying ? (flyOut(daylight) ? 2 : 1) : 0;
    // Only the two silver gulls call in the spatial audio mix.
    this.birds.length = flying ? 2 : 0;
    if (flying) {
      const centre = this.follow(dt, boat);
      for (let bird = 0; bird < BIRDS; bird++) {
        const pose = gullPose(bird, time, centre), k = FLOCK + 1 + bird * GULL;
        if (bird<2) this.birds[bird] = pose;
        if (lesson && bird===5 && !flyOut(daylight)) { f[k+7]=0; continue; }
        this.flight.place(pose,bird,time,daylight,boats,this.onWater,this.sample,this.impacts);
        if (this.flight.fishing!=="tern") f[FLOCK]=this.flight.fishing==="catch" ? 4 : 3;
        if (!this.flight.opacity) { f[k+7]=0; continue; }
        toWorld(pose.x, pose.z, pose.y, this.at);
        const q = this.turn.setFromEuler(this.angles.set(this.flight.pitch, -pose.heading * Math.PI / 180, -pose.bank));
        f[k] = this.at.x; f[k+1] = this.at.y; f[k+2] = -this.at.z;
        f[k+3] = -q.x; f[k+4] = -q.y; f[k+5] = q.z; f[k+6] = q.w;
        f[k+7] = this.flight.opacity*gullFade(this.at.distanceTo(camera.position));
        let n = k + 8;
        beatWing(this.ribs, pose, (_, reach, lift, angle, twist) => {
          const spread=1-.88*this.flight.fold;
          f[n++] = reach*spread; f[n++] = lift*spread; f[n++] = angle; f[n++] = this.flight.fold ? 4+this.flight.fold : twist;
        });
      }
    }

    this.drift(time, height, !preview && !lesson, boat);
    let bells = 0;
    const m = this.bells.instanceMatrix.array;
    for (let i = 0; this.bells.visible && i < this.bells.count && bells < BELLS; i++) {
      // Past 16 m the river's own reflection hides them.
      if (Math.hypot(m[16*i+12] - camera.position.x, m[16*i+14] - camera.position.z) > 16) continue;
      writeMatrix(f, JELLIES + 1 + 12 * bells++, m, i);
    }
    f[JELLIES] = bells;
  }

  private quads(f: Float32Array, { camera, time, tick, preview, lesson }: Scene) {
    const visible = !preview && !lesson, { hull, parts } = this.crew;
    this.row(tick * TICK, visible, camera, (x, z, t) => this.heightAt(x, z, t), time, this.impacts);
    const drawn = this.river.getObjectByName("rowing-quads")!.visible;
    for (let lane = 0; lane < ROWING_LANES.length; lane++) {
      const k = QUADS + lane * QUAD, m = hull[0].instanceMatrix.array;
      // A crew out of the picture is left as nothing, far under the river.
      const shown = drawn && m[16*lane+5] !== 0;
      f[k] = +shown;
      if (!shown) continue;
      hull[0].getMatrixAt(lane, this.placed).decompose(this.at, this.turn, this.size);
      const q = this.turn;
      f[k+1] = this.at.x; f[k+2] = this.at.y; f[k+3] = -this.at.z;
      f[k+4] = -q.x; f[k+5] = -q.y; f[k+6] = q.z; f[k+7] = q.w;
      for (let seat = 0; seat < CREW; seat++) for (const { mesh, each, joint } of parts) {
        for (let side = 0; side < each; side++) {
          writeMatrix(f, k + 8 + 12 * (seat * JOINTS + joint + side), mesh.instanceMatrix.array, (lane * CREW + seat) * each + side);
        }
      }
    }
  }
}

/** The top three rows of a matrix, turned from Three's hand to Unity's: z changes sign on the way in and on the way out. */
function writeMatrix(f: Float32Array, at: number, from: ArrayLike<number>, index: number) {
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    f[at++] = from[16 * index + 4 * col + row] * ((row === 2) !== (col === 2) ? -1 : 1);
  }
}
