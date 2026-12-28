import { Scene as View, type PerspectiveCamera } from "three";
import { coursePoint, finishLine, finishPin, lineEnds, markPoint, startLine, type Boat } from "../../src/sim/boat";
import { FLEET, TOM_TOM, type FleetBoat } from "../../src/sim/fleet";
import { difference, unit, wrap, type Point } from "../../src/sim/math";
import { washAt, type Pass } from "../../src/sim/wash";
import { RIDGE } from "../../src/render/water/wash";
import { ROWING_LANES, rowingPose } from "../../src/sim/rowers";
import { castsShadows, TICK, type RaceState } from "../../src/sim/race";
import { GUST_RANGE, GUST_TILE, patchState, type PatchState } from "../../src/sim/gusts";
import { drawGusts, GUST_TEXELS } from "../../src/render/water/gust-map";
import { offset, type Target } from "../../src/challenges/course";
import { createWindArrows, WIND_ARROWS } from "../../src/render/wind-arrows";
import { createChop } from "../../src/render/water/surface";
import { createFish } from "../../src/render/fish";
import { hullPose, wreckOrigin } from "../../src/render/wreck";
import { capsizeRoll, inWater } from "../../src/render/sabot/sailor-pose";

// Keep in sync with FleetFrame.cs. One view over WebAssembly memory is valid for
// one Update only, since the player can grow its heap afterwards.
export const VERSION = 7;
const BOATS = 22, STRIDE = 26, MARKS = 16;
const FIRST = 64, PINS = FIRST + BOATS * STRIDE, ROWERS = PINS + MARKS * 4;
const BURST = ROWERS + 8, WIND = BURST + 3;
const PATCHES = WIND + 1 + WIND_ARROWS * 6;
const FISH = PATCHES + 2 + GUST_TEXELS ** 2;
export const PACKET_LENGTH = FISH + 16;
const degrees = 180 / Math.PI;
const port = coursePoint(startLine.along, -startLine.halfWidth);
const starboard = coursePoint(startLine.along, startLine.halfWidth);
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
  jump: boolean;
  goal?: Point | null;
  line: number;
  ghost?: { boat: Boat; entry: FleetBoat };
}

export class Packet {
  readonly chop = createChop("high", true);
  // Reuse the original gust, waterline and lee calculations. Only the sampled
  // positions, strengths and phases cross into Unity's single wind mesh.
  readonly breeze = createWindArrows(new View());
  private readonly pond = new View();
  private readonly fish = createFish(this.pond);
  private onWater = (_x:number,_z:number) => true;
  setLand(test:(x:number,z:number)=>boolean) {
    this.breeze.setLand(test);
    this.onWater = (x,z)=>!test(x,z);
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
    if (f.length !== PACKET_LENGTH) throw Error("Wrong Tom Tom player version");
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
    f[19] = s.line;
    if (s.line) {
      const [a, b] = s.line === 2 ? lineEnds(finishLine(state.boat.course)) : [port, starboard];
      f[20] = a.x; f[21] = a.z; f[22] = b.x; f[23] = b.z;
    }
    const passage = s.preview || s.lesson ? null : state.pass;
    this.passage = passage ?? null;
    f[24] = !passage ? 0 : passage.kind === "RiverCat" ? 3 : passage.kind === "Cruiser" ? 2 : 1;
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
      f[k+15] = +s.twoUp;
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
    for (let i = 0; i < ROWING_LANES.length; i++) {
      const p = rowingPose(s.tick * TICK, ROWING_LANES[i]), k = ROWERS + 4*i;
      f[k] = p.x; f[k+1] = p.z; f[k+2] = p.heading;
      f[k+3] = s.preview || s.lesson ? -1 : (s.tick * TICK * 2.9 + ROWING_LANES[i] + 2*Math.PI) % (2*Math.PI);
    }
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
    this.fish.update(time,state.boat,!s.preview && !s.still,this.onWater);
    const [fish, first, second] = this.pond.children;
    f[FISH] = +fish.visible;
    if (fish.visible) {
      f[FISH+1] = fish.position.x; f[FISH+2] = fish.position.y; f[FISH+3] = -fish.position.z;
      const q = fish.quaternion;
      f[FISH+4] = -q.x; f[FISH+5] = -q.y; f[FISH+6] = q.z; f[FISH+7] = q.w;
    }
    for (let i=0; i<2; i++) {
      const ring = i ? second : first, at = FISH+8+4*i;
      f[at] = ring.visible ? ring.scale.x : 0;
      if (ring.visible) {
        f[at+1] = ring.position.x; f[at+2] = water.heightAt(ring.position.x,-ring.position.z,time)+.032;
        f[at+3] = -ring.position.z;
      }
    }
    return VERSION;
  }
}
