// Club boats reach back and forth inside surveyed pockets of open water.
// They have no race state, never move the player and always give way.
import {
  Color, Euler, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3,
} from "three";
import { clamp, radians, type Point } from "../../sim/math";
import { partyBerth } from "../../sim/party";
import { partyFleet } from "../environment/party";
import { sceneryMaterial } from "../environment/build";
import { INK, RED, RIVET, WHITE, site } from "./site";

// Centre, outer radius, number and size. Leave room outside the loop
// for a passing manoeuvre. Turns follow the prevailing breeze, so the
// whole circle must clear mooring swings, piers and scheduled ferry runs.
export const reaches = [
  [-8330, 578, 220, 3, .91], [-6350, 370, 134, 3, .83], [-4895, -167, 122, 2, .77],
  [-1700, -3100, 125, 3, .73], [-1030, -787, 101, 2, .85], [-1395, 745, 70, 2, .63],
  [80, -51, 16, 1, .5], [137, 60, 18, 1, .54], [700, -210, 48, 2, .62], [880, -990, 163, 3, .98],
  [1790, -2860, 130, 2, .8], [2270, -1400, 170, 3, 1.05], [3540, -1440, 93, 2, .86],
  [4558, -2332, 198, 3, 1.09], [5520, -1450, 143, 3, 1.18], [5850, -2820, 213, 4, 1.14],
  [7490, -2440, 214, 4, 1.21], [7540, -1670, 269, 3, 1.04], [8824, -3020, 286, 5, 1.19],
  [9084, -600, 285, 4, 1.18], [10230, 975, 382, 5, 1.28], [9295, 2275, 403, 5, 1.3],
  [9887, 3707, 261, 3, 1.04], [8360, 1740, 364, 5, 1.12], [7520, 2760, 246, 3, .88],
  [6040, 3410, 221, 3, .89], [5085, 4675, 144, 2, .72],
  // Between the Longueville moorings and the rowing course there is
  // only room for one boat per loop to tack around a visiting Sabot.
  [-142, -3, 42, 1, .82], [-10, -45, 27, 1, .72], [-52, 62, 13.5, 1, .5],
  [38, 15, 15.5, 1, .52], [174, -15, 17, 1, .55], [-26, -131, 14, 1, .52],
] as const;

const colours = [0x2a82b0, 0xd3432d, 0xf2b834, 0x2c9889, 0xbc3d47, 0x224068, 0xe8e2ca, 0xdb6225];
const paint = colours.map(c => new Color(c));

function daysailer() {
  const { at, box, b, bar } = site(0, 0, 0);
  const sheer = (j: number, side: number, y: number) => {
    const t = j / 8;
    return at(side * (1.31 - .55 * (1 - t) ** 3 - t ** 3 * 1.31) * (y < 0 ? .7 : 1), y + .34 * t ** 3, 8.4 * t - 4.2);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const panel = (lo: number, hi: number, colour: number) =>
        b.quad(sheer(i, s, lo), sheer(i + 1, s, lo), sheer(i + 1, s, hi), sheer(i, s, hi), colour);
      b.tint = 1;
      panel(-.53, .61, WHITE);
      b.tint = 0;
      panel(.61, .77, WHITE);
      b.quad(sheer(i, s, .77), sheer(i + 1, s, .77), sheer(i + 1, 0, .77), sheer(i, 0, .77), 0xbba68a);
    }
    bar(at(s, .71, -.1), at(0, 10.8, .59), .034, RIVET);
    // Two crew on the cockpit coaming, with contrasting PFDs.
    const z = -1.78 + .47 * s;
    b.cylinder(at(.84 * s, .77, z), .23, .59, s > 0 ? RED : 0xffb927, 5, .26);
    b.cylinder(at(.84 * s, 1.36, z), .148, .31, 0xb07854, 6, .154, INK);
    b.cylinder(at(.84 * s, 1.62, z), .19, .11, WHITE, 6, .1);
    bar(at(s * .85, 1.27, z), at(s * .44, 1.02, z + .26), .14, INK);
  }
  b.quad(sheer(0, -1, .77), sheer(0, 1, .77), sheer(0, 1, -.53), sheer(0, -1, -.53), WHITE);
  box(0, .78, -2.13, 1.45, .13, 2.58, 0x493a32);
  bar(at(0, .84, -4.18), at(-.39, 1.05, -2.16), .078, 0xb87947);
  bar(at(-.39, 1.05, -2.16), at(-.44, 1.04, -1.99), .05, INK);
  box(0, 1.01, .65, 1.72, .54, 2.89, 0x475962, WHITE);
  box(0, 5.98, .59, .099, 10.62, .12, RIVET);
  bar(at(0, .97, 4.12), at(0, 10.47, .59), .045, INK);

  // A curved main with a coloured head and two distinct reef bands.
  // Only canvas and boom cross the centreline when the boat changes tack.
  const hull = b.triangles;
  for (const main of [true, false]) {
    const point = (i: number, j: number) => {
      const u = i / 5, v = j / 6;
      const luff = main ? .59 : 4.15 - 3.55 * v;
      const chord = (main ? 3.63 : 2.93) * (1 - v) + (main ? .39 : .05);
      const belly = Math.sin(u * Math.PI) * (main ? .15 : .27);
      return at(chord * (.47 * u + belly), (main ? 2 : 1.19) + v * (main ? 9.27 : 9.22) + .5 * u * (1 - v),
        luff - u * chord * .94);
    };
    for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) {
      b.tint = (main ? j === 5 || j === 1 && i > 1 : j !== 3 && i < 4) ? 1 : 0;
      b.quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), WHITE);
    }
    b.tint = 0;
    if (main) {
      bar(point(0, 0), point(5, 0), .11, RIVET);
      bar(point(4, 0), at(0, .87, -1.92), .043, INK);
      for (const j of [2, 3.5, 5]) bar(point(3.6, j), point(5, j), .038, 0xb5bcb9);
    }
  }
  const geometry = b.build();
  const canvas = new Float32Array(geometry.attributes.position.count);
  canvas.fill(1, hull * 3);
  geometry.setAttribute("canvas", new Float32BufferAttribute(canvas, 1));
  const material = sceneryMaterial({ doubleSided: true, tinted: true });
  const base = material.onBeforeCompile;
  material.customProgramCacheKey = () => "harbour-daysailers";
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.vertexShader = "attribute float sheet; attribute float canvas;\n" + shader.vertexShader
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        objectNormal.yz *= mix(1., sheet, canvas);`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed.x *= mix(1., sheet, canvas);`);
  };
  return { geometry, material };
}

type Course = typeof reaches[number];
const tau = 2 * Math.PI;

interface Passing {
  side: number;
  run: number;
  bow: number;
  // Last position, offset from the intended track and relative course.
  east: number; north: number;
  x: number; z: number;
  dx: number; dz: number;
}

export class Reach {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly count: number;
  readonly scale: number;
  readonly length: number;
  // Reserve an extra hull width at each turn so a passing yacht can
  // round the player instead of skidding sideways along a hard limit.
  private readonly room: number;
  private readonly arc: number;
  private readonly leg: number;
  private readonly avoid: Passing[];
  // Output in chart coordinates, heading in radians.
  east = 0; north = 0; heading = 0; sheet = 0;

  constructor([x, z, radius, count, scale]: Course) {
    this.x = x; this.z = z; this.radius = radius; this.count = count; this.scale = scale;
    this.room = 2.6 + 5.4 * scale;
    this.arc = Math.min(65, radius * .48);
    this.leg = 2 * (radius - this.arc - this.room);
    this.length = 2 * this.leg + tau * this.arc;
    this.avoid = Array.from({ length: count }, () => ({
      side: 0, run: 0, bow: 0, east: 0, north: 0, x: 0, z: 0, dx: 0, dz: 0,
    }));
  }

  reset() {
    for (const pass of this.avoid) pass.side = 0;
  }

  /** Two reciprocal beam reaches joined by tangent semicircles. Choose
   * which side to pass on as the boats close, then ease back onto course. */
  position(i: number, wind: number, metres: number, player: Point) {
    const half = this.length / 2;
    const distance = metres % this.length, sign = distance >= half ? -1 : 1;
    const u = distance % half, t = Math.max(0, (u - this.leg) / this.arc);
    const a = sign * (Math.min(u, this.leg) - .5 * this.leg + this.arc * Math.sin(t));
    const b = -sign * this.arc * Math.cos(t);
    const c = Math.cos(wind), s = Math.sin(wind);
    const x = this.x + c * a + s * b, z = this.z - s * a + c * b;
    const heading = wind + Math.PI * .5 - t + (sign < 0 ? Math.PI : 0);
    this.heading = heading;
    this.east = x; this.north = z;
    const dx = x - player.x, dz = z - player.z;
    const d2 = dx * dx + dz * dz;
    if (this.avoid[i].side || d2 < (5 * this.room) ** 2)
      this.giveWay(i, metres, player, dx, dz, Math.sqrt(d2));
    this.sheet = clamp(Math.sin(this.heading - wind) * 3.5, -1, 1);
  }

  private giveWay(i: number, metres: number, player: Point, dx: number, dz: number, gap: number) {
    const { heading, room } = this, pass = this.avoid[i];
    // Choose the side from the relative track of both boats. During
    // the pass, keep that side even if the player changes course.
    const ds = metres - pass.run;
    const fresh = !pass.side || ds < 0 || ds > room;
    const vx = dx - pass.dx, vz = dz - pass.dz;
    const speed = Math.hypot(vx, vz);
    const moving = !fresh && speed > 1e-5;
    const ux = moving ? vz / speed : Math.cos(heading);
    const uz = moving ? -vx / speed : -Math.sin(heading);
    const across = dx * ux + dz * uz;
    if (fresh || gap > 2.7 * room) pass.side = across < 0 ? -1 : 1;

    const f = clamp((5 * room - gap) / (4 * room), 0, 1);
    const shift = pass.side * f * f * (3 - 2 * f) * clamp(room - across * pass.side, 0, room);
    // Limit a detour by the distance the yacht actually sailed. A tack
    // can reverse the relative velocity in one frame, and a pursuing
    // player can push a boat several metres off its intended line.
    const px = this.x - player.x, pz = this.z - player.z;
    const blend = fresh ? 1 : 1 - Math.exp(-2.2 * ds / room);
    let east = dx + pass.x + (shift * ux - pass.x) * blend;
    let north = dz + pass.z + (shift * uz - pass.z) * blend;
    if (!fresh) {
      const ex = pass.east - player.x, nz = pass.north - player.z;
      const len = Math.hypot(ex, nz);
      const radius = Math.hypot(ex - px, nz - pz);
      // Reserve the extra water outside the normal circuit for a
      // pursuit. Turning back too early can trap us against the player.
      const edge = clamp((radius - this.radius) / room, 0, 1);
      const stride = 1.32 * ds;
      let step = stride;
      if (len > 0 && len < room * 1.5 && edge > 0) {
        // At the edge of the reach, round a pursuing boat on whichever
        // side takes us inshore of our course sooner.
        const toward = (ex * (ex - px) + nz * (nz - pz)) / (len * radius);
        const flank = ex * pz < nz * px ? -1 : 1;
        const turn = edge * clamp((1.5 - len / room) * 3, 0, 1) * clamp((toward + .1) * 2.8, 0, 1);
        // The previous position minus its detour gives the last
        // intended point. Subtract the relative course to recover the
        // player's movement since then, including during a tight turn.
        const travel = Math.hypot(ex - pass.x - pass.dx, nz - pass.z - pass.dz);
        step = Math.max(step, travel * 1.09 * turn);
        east += (ex - flank * nz * step / len - east) * turn;
        north += (nz + flank * ex * step / len - north) * turn;
      }
      // A change of tack can put the old target behind us. Keep moving
      // forward and round the player on the tangent nearest the bow.
      const hx = Math.sin(pass.bow), hz = Math.cos(pass.bow);
      let ax = east - ex, az = north - nz;
      const add = Math.max(0, .05 * ds - ax * hx - az * hz);
      ax += add * hx;
      az += add * hz;
      if (len > 0 && len < 1.7 * room) {
        const ahead = -(ex * hx + nz * hz) / len;
        const steer = (1 - edge) * clamp((1.7 - len / room) * 2, 0, 1) * clamp((ahead + .05) * 2, 0, 1);
        const v = (ex * hz > nz * hx ? 1 : -1) * stride / len;
        ax += (-nz * v - ax) * steer;
        az += (ex * v - az) * steer;
      }
      const travel = Math.hypot(ax, az);
      const rate = travel > step ? step / travel : 1;
      east = ex + ax * rate;
      north = nz + az * rate;
    }
    const distance = Math.hypot(east, north);
    if (distance < room) {
      east = room * (distance ? east / distance : ux * pass.side);
      north = room * (distance ? north / distance : uz * pass.side);
    }
    // Bound the *whole reach*, leaving the length of the leg free for
    // evasive action. If the bank limit and the player's clearance
    // overlap, their nearest intersection satisfies both.
    const limit = this.radius + 1.36 * room;
    const offset = Math.hypot(east - px, north - pz);
    if (offset > limit) {
      const sign = px * north - pz * east < 0 ? -1 : 1;
      east = px + (east - px) * limit / offset;
      north = pz + (north - pz) * limit / offset;
      if (east * east + north * north < room * room) {
        const len = Math.hypot(px, pz), u = (len * len + room * room - limit * limit) / (2 * len);
        const v = sign * Math.sqrt(Math.max(0, room * room - u * u));
        east = (u * px - v * pz) / len;
        north = (u * pz + v * px) / len;
      }
    }
    // Follow the path actually sailed, including when the player cuts
    // across our bow. Limit yaw by distance sailed, so a pause freezes it.
    const sx = east + player.x - pass.east, sz = north + player.z - pass.north;
    pass.x = east - dx;
    pass.z = north - dz;
    const clear = gap > 5 * room && pass.x ** 2 + pass.z ** 2 < .00001;
    if (fresh) pass.bow = heading;
    else if (ds > 0) {
      const bearing = clear || sx * sx + sz * sz < .005 * ds * ds ? heading : Math.atan2(sx, sz);
      const error = bearing - pass.bow;
      const turn = Math.atan2(Math.sin(error), Math.cos(error));
      const yaw = 2 * ds / room;
      if (clear && Math.abs(turn) <= yaw) pass.side = 0;
      pass.bow += clamp(clear ? turn : turn * (1 - Math.exp(-6 * ds / room)), -yaw, yaw);
    }
    pass.run = metres;
    this.east += pass.x;
    this.north += pass.z;
    this.heading = pass.bow;
    pass.dx = dx; pass.dz = dz;
    pass.east = this.east;
    pass.north = this.north;
  }
}

export type SailWash = (course: Reach, time: number, level: number, pitch: number, strength: number) => void;

export function clubSailing() {
  const courses = reaches.map(p => new Reach(p));
  const { geometry, material } = daysailer();
  const capacity = courses.reduce((n, p) => n + p.count, 0);
  const sheet = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute("sheet", sheet);
  const boats = new InstancedMesh(geometry, material, capacity);
  const parties = partyFleet(capacity);
  boats.add(parties.mesh);
  boats.name = "Club sailing";
  boats.frustumCulled = false;
  const q = new Quaternion(), angles = new Euler(0, 0, 0, "YXZ");
  const m = new Matrix4(), p = new Vector3(), size = new Vector3();
  function update(player: Point, time: number, prevailing: number, knots: number,
      height: (x: number, z: number, t: number) => number, wash?: SailWash) {
    const wind = radians(prevailing);
    parties.begin();
    let n = 0, offset = 0;
    for (let j = 0; j < courses.length; j++) {
      const course = courses[j];
      const first = offset;
      offset += course.count;
      const dx = player.x - course.x, dz = player.z - course.z;
      if (dx * dx + dz * dz > (1530 + course.radius) ** 2) continue;
      const pace = (1.34 + .136 * knots) * Math.sqrt(course.scale);
      for (let i = 0; i < course.count; i++) {
        const run = (i + .28 * (j % 3)) * course.length / course.count + time * pace;
        course.position(i, wind, run, player);
        const x = course.east, z = course.north, d2 = (player.x - x) ** 2 + (player.z - z) ** 2;
        if (d2 > 1530 ** 2) continue;
        let y = 0, pitch = 0;
        if (d2 < 170 ** 2) {
          // Match the water under the fore and aft quarters. Lose the
          // little bow waves first, then the motion, without a step.
          const arm = 2.96 * course.scale, dx = arm * Math.sin(course.heading), dz = arm * Math.cos(course.heading);
          const fore = height(x + dx, z + dz, time), aft = height(x - dx, z - dz, time);
          const fade = clamp((170 ** 2 - d2) / 14000, 0, 1);
          y = (fore + aft) * .5 * fade;
          pitch = clamp((fore - aft) / (2 * arm), -.096, .096) * fade;
          if (d2 < 135 ** 2) wash?.(course, time, y, pitch, clamp((135 ** 2 - d2) / 11500, 0, 1));
        }
        const heel = course.sheet * (.05 + .006 * knots + .022 * Math.sin(time * 1.12 + i));
        p.set(x, y, -z);
        q.setFromEuler(angles.set(pitch, -course.heading, -heel));
        boats.setMatrixAt(n, m.compose(p, q, size.setScalar(course.scale)));
        if (d2 < 110**2 && partyBerth(first+i, capacity)) {
          parties.hear(x,z);
          parties.draw(m,.77,2.56,.93,time+i*.19);
        }
        boats.setColorAt(n, paint[(i + j * 3) % paint.length]);
        sheet.setX(n++, course.sheet);
      }
    }
    parties.end();
    boats.visible = n > 0;
    boats.count = n;
    if (!n) return;
    boats.instanceMatrix.needsUpdate = true;
    boats.instanceColor!.needsUpdate = true;
    sheet.needsUpdate = true;
  }
  return { boats, parties: parties.sources, update, reset: () => courses.forEach(c => c.reset()) };
}
