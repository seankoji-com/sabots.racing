// Self-contained rules for the macOS player and Editor. The system JS engine
// executes this bundle from a TextAsset, with no Web view or network access.
import { applyEvent, createRace, KEYS, LIVE_PHYSICS, racePlace, stepRace, TICK } from "../../src/sim/race";
import { RIVER_COURSE, SPRINT, resetToCourse } from "../../src/sim/boat";
import { HeightGrid, type GridSection } from "../../src/render/environment/data";
import { TOM_TOM } from "../../src/sim/fleet";
import { raceGuide } from "../../src/sim/pilot";
import { bearingTo, difference, distance } from "../../src/sim/math";
import { ChaseCamera } from "../../src/render/camera";
import { Glide } from "../../src/render/glide";
import { wreckView } from "../../src/render/wreck";
import { lightingFor, sailSun } from "../../src/render/environment/sun";
import { Packet, PACKET_LENGTH } from "../Web/packet";

const packet = new Packet(), sun = lightingFor("afternoon").direction, camera = new ChaseCamera(16/9);
// Supplied by tools/unity/native.mjs from the same two height grids the Web
// player loads. The native rules run in JavaScriptCore, which has no fetch().
declare const tomTomHeights: {section:GridSection;values:number[]}[];
const [near,far] = tomTomHeights.map(({section,values})=>new HeightGrid(section,new Uint16Array(values)));
export const onBank = (x:number,z:number) => (near.contains(x,z) ? near : far).at(x,z) > -.3;
packet.setLand(onBank);
const out = new Float32Array(PACKET_LENGTH+16);
const message = out.subarray(0,PACKET_LENGTH), hud = out.subarray(PACKET_LENGTH);
let glide = new Glide(), race = createRace({assistance:"fun",freeWind:9});
let accumulator = 0, elapsed = 0, mode = 0, previous = 0, jump = true;
let warning = 0;
const levels = ["fun","club","expert"] as const;

function start(choice:number, level:number) {
  mode = choice;
  race = createRace({
    assistance: levels[level], startMode:"learn", physics:LIVE_PHYSICS, wrecks:true,
    course:choice === 2 ? RIVER_COURSE : choice === 1 ? SPRINT : undefined,
    freeWind: choice === 0 || choice === 3 ? 9 : undefined,
    riverCat:true,trafficRoll:.35,
  });
  accumulator = previous = warning = 0;
  jump = true;
  camera.reset(race.boat);
  glide = new Glide();
  glide.note(race,[race.boat,...race.rivals]);
}

function input(keys:number) {
  for (let i=0; i<KEYS.length; i++) {
    if (!((previous ^ keys) & (1<<i))) continue;
    const down = !!(keys & (1<<i)), key = KEYS[i];
    if (key === "q" || key === "e") camera.glance(key,down);
    else applyEvent(race,{tick:race.tick,type:down ? "down":"up",key});
  }
  previous = keys;
}

// Commands 1–3 launch a race or free sail. -1 returns to the dock.
export function render(dt:number, aspect:number, keys:number, command:number, level:number, quality:number) {
  if (command || jump) start(command === -1 ? 0 : command,level);
  dt = Math.max(0, Math.min(.25,dt));
  elapsed += dt;
  const {boat, rivals} = race, boats = [boat,...rivals];
  if (mode) {
    // A negative value carries the next 15 two-bit helm positions for the
    // timing run only. A missed display frame cannot delay a recorded turn.
    if (keys >= 0) input(keys);
    let controls = ~keys;
    accumulator += dt;
    while (accumulator >= TICK && race.mode === "sailing") {
      if (keys < 0) { input(controls & 3); controls >>>= 2; }
      stepRace(race);
      if (race.freeSail && onBank(boat.x,boat.z)) {
        resetToCourse(boat);
        camera.reset(boat);
        glide = new Glide();
        jump = true;
        warning = elapsed+3;
      }
      glide.note(race,boats,race.pass);
      accumulator -= TICK;
    }
    if (race.mode === "finished") accumulator = 0;
  }
  const tick = glide.place(race,boats,Math.min(1,accumulator/TICK),race.pass);
  const lens = camera.camera;
  lens.aspect = aspect;
  lens.updateProjectionMatrix();
  if (!mode) {
    const yaw = .52+.29*Math.sin(elapsed*.18);
    const distance = 5.65*Math.max(1,1.56/aspect);
    lens.position.set(boat.x-Math.sin(yaw)*distance,2.25,-boat.z+Math.cos(yaw)*distance);
    lens.fov = 50;
    lens.lookAt(boat.x,1.8,-boat.z);
    lens.translateX(-Math.min(2.23,aspect*distance*.232));
  } else {
    const wreck = boat.wreck ? Math.max(0,tick-boat.wreck.tick)*TICK : null;
    camera.update(wreck === null ? boat : {...boat,...wreckView(boat,wreck)},dt,rivals,race.countdown,{
      heave:packet.heightAt(boat.x,boat.z,elapsed),gust:boat.wind/race.wind.speed,
      side:Math.min(1.1,aspect*1.7),calm: wreck !== null,
    });
    if (wreck !== null) {
      const back = Math.min(1,wreck/.7);
      lens.translateZ(6*back); lens.translateY(2.2*back); lens.rotateX(-.06*back);
    }
  }
  lens.updateMatrixWorld();
  const goal = race.freeSail ? race.outing?.course.targets[race.outing.index] : raceGuide(race).target;
  const line = !mode || race.freeSail || boat.finished ? 0 : boat.phase === 2 ? 2 : boat.phase === 0 ? 1 : 0;
  const sunlight = sailSun("afternoon",mode ? tick*TICK : 0,sun);
  packet.send(message,{
    state:race, boats, selected:TOM_TOM, twoUp:race.assistance==="fun",
    camera:lens, preview:!mode,lesson:false,targets:mode ? race.outing : undefined,
    dt,showWind:!!mode && !boat.finished,still:false,time:elapsed,tick,preset:quality,jump,
    daylight:sunlight.blend,sun,line,
  });
  hud[0]=mode; hud[1]=race.countdown; hud[2]=boat.finishTime ?? boat.time;
  hud[3]=boat.speed*1.944; hud[4]=racePlace(race); hud[5]=boat.phase;
  hud[6]=race.outing ? race.outing.index : boat.leg;
  hud[7]=boat.finished ? boat.wreck ? 2 : 1 : 0;
  hud[8]=goal ? distance(boat.x,boat.z,goal) : -1;
  hud[9]=goal ? difference(bearingTo(boat.x,boat.z,goal),boat.heading) : 0;
  hud[10]=boat.heel; hud[11]=boat.steer; hud[12]=boat.heading;
  hud[13]=boat.trimState === "flapping" ? -1 : boat.trimState === "tight" ? 1 : boat.trimState === "into wind" ? 2 : 0;
  hud[14]=boat.course.marks.length;
  hud[15]=warning > elapsed ? 2 : race.sailors[0].recalled ? 1 : 0;
  glide.restore();
  jump = false;
  return out;
}
