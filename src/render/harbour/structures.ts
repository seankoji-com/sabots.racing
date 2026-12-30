// Major structures are built in metres in their own local frames. The
// resulting meshes live at chart coordinates, in the same reflection and
// lighting passes as the river. One draw per site, culled independently.
import { DoubleSide, Group, Mesh, MeshLambertMaterial, Vector3 } from "three";
import type { HarbourChart } from "../../harbour/chart";
import { CROSSINGS, GLADESVILLE, HARBOUR, LIGHTS } from "../../harbour/crossings";
import type { Point } from "../../sim/math";
import { bigWheel, northShoreLine } from "./transit";
import type { MeshBuilder } from "../environment/build";
import { sceneryMaterial, sceneryShader } from "../environment/build";
import type { Lighting } from "../environment/sun";
import { pylons } from "./pylons";
import { spanModel, openingLeaf } from "./bridges";
import { circularQuay, manlyWharf } from "./wharves";
import { site, STEEL, RIVET, STONE, GRANITE, WHITE, INK, RED } from "./site";

const tau = 2 * Math.PI;

function harbourBridge() {
  const bridge = site(HARBOUR.x, HARBOUR.z, HARBOUR.heading);
  const { at, b, box, bar } = bridge;
  // The suspended deck is clear underneath. The four masonry pylons sit
  // beyond the arch bearings, on the tips of the two headlands.
  box(0, 55, 0, 49, 4, 1149, STEEL, 0x595756);
  const half = 251.5, panels = 28, panel = 2 * half / panels;
  const arch = (x: number, t: number, upper = false) =>
    at(x, upper ? 132.6 - 83 * t * t : 114.8 - 107 * t * t, half * t);
  for (const side of [-1, 1]) {
    const x = side * 15;
    box(side * 24, 57.5, 0, 1.5, 1, 1149, RIVET);
    box(side * 24.6, 59.2, 0, .25, .25, 1149, STEEL);
    box(side * 24.6, 58.5, 0, .16, .16, 511, RIVET);
    // Maintenance rails, and the two narrow inspection ways on the arch.
    for (const track of [12, 21]) box(side * track, 52.2, 0, .62, .72, 512, RIVET);
    for (let i = 0; i <= panels; i++) {
      const t = 2 * i / panels - 1;
      const low = arch(x, t), high = arch(x, t, true);
      bar(low, high, 1.1);
      if (low.y > 58) {
        for (const offset of [-.53, .53]) bar(at(x + offset, 55, t * half), arch(x + offset, t), .4);
        box(x, 58, t * half, 2.4, 3, 2.4, STEEL);
      }
      if (i === panels) break;
      const n = 2 * (i + 1) / panels - 1;
      for (const upper of [true, false]) {
        const a = arch(x, t, upper), d = arch(x, n, upper);
        bar(a, d, 2.12, STEEL, 2.7);
        bar(a, arch(-x, n, upper), .57, RIVET);
        if (side === 1) bar(a, arch(-x, t, upper), .92);
        if (upper) {
          const rail = (r: number) => arch(x + side * .9, r, true).add(new Vector3(0, 2.44, 0));
          bar(rail(t), rail(n), .16, 0x8b9089);
          bar(a, rail(t), .18, RIVET);
        }
        // Gussets pick out the truss joints in silhouette without an
        // extra instance or a separate pass for the rivets.
        const plate = (dx: number, y: number) => at(x + side * 1.14, a.y + y, t * half + dx);
        b.quad(plate(-1.9, -.6), plate(1.9, -.6), plate(.8, 1.6), plate(-.8, 1.6), RIVET);
      }
      bar(t < 0 ? low : high, arch(x, n, t < 0), 1.36, STEEL);
    }
    pylons(bridge, side);
    for (let i = 0; i < 5; i++) {
      const z = side * (308 + i * 55);
      b.tint = 1;
      box(0, 20, z, 34, 50, 8.5, STONE, GRANITE);
      b.tint = 0;
      box(0, 46, z, 43, 3, 10, GRANITE);
      for (const sx of [-1, 1]) {
        const u = 19 * sx;
        box(u, 46, z + side * 27, 1.6, 1.8, 55, STEEL);
        for (let k = 0; k < 6; k++) bar(at(u, k % 2 ? 46 : 54, z + k * 9 * side),
          at(u, k % 2 ? 54 : 46, z + (k + 1) * 9 * side), .73);
      }
    }
    // The road continues down the approaches, until its retaining walls
    // and abutments disappear into Milsons Point and The Rocks.
    for (let j = 0; j < 6; j++) {
      const u = side * (574 + 36 * j), v = u + 36 * side;
      const h = 55 - j * 4.7;
      bar(at(0, h, u), at(0, h - 4.7, v), 48.6, 0x575a59, 4);
      b.tint = 1;
      box(0, (h - 4) / 2, (u + v) / 2, 42, h - 4, 36.1, STONE);
      b.tint = 0;
      for (const sx of [-1, 1]) {
        bar(at(sx * 24, h + 2, u), at(sx * 24, h - 2.7, v), 1.3, GRANITE, 1.5);
        box(22 * sx, h * .46, u, 2.2, h - 2, 3, GRANITE);
      }
    }
    // Crown flag and mast.
    b.cylinder(at(x, 132, 0), .2, 13, 0xc8c6bb);
    const cloth = (i: number, y: number) => at(x + .42 * Math.sin(i * 1.17), y - i * .09, -i * .9);
    for (let i = 0; i < 7; i++) b.quad(cloth(i, 144.9), cloth(i + 1, 144.9),
      cloth(i + 1, 141.8), cloth(i, 141.8), i === 0 && side === 1 ? RED : 0x17396d);
  }
  for (let i = -27; i <= 27; i++) {
    const z = i * panel / 2;
    box(0, 53.3, z, 49, 1.3, 1.25, RIVET);
    for (const sx of [-1, 1]) {
      box(sx * 24.4, 58.4, z, .2, 1.7, .25, STEEL);
      if (i % 3 === 0) {
        bar(at(sx * 22.6, 57, z), at(sx * 22.6, 63.2, z), .22, RIVET);
        box(sx * 22.6, 63.5, z, .55, .65, .55, WHITE);
      }
    }
  }
  return b;
}

function operaHouse(near: boolean) {
  const { at, box, b, bar } = site(4185, -2212, 9);
  const bronze = 0x986e48, glass = 0x3b5155, lip = 0xe2d9bd;
  // Quay promenade, recessed lower level and the stepped granite podium.
  b.tint = 1;
  box(0, 1.1, 0, 115, 5.8, 174, 0xbca088, 0xd7b999);
  b.tint = 0;
  box(0, 6.5, 6, 103, 5.2, 143, glass);
  box(0, 10.7, 6, 109, 4.3, 154, 0xcaac90, 0xdfc6ab);
  box(0, 13.2, 6, 105, .8, 150, 0xaf9272, 0xe2c8ac);
  box(0, 4.5, 83, 107, 1.3, 1.7, 0xc6a482);
  if (near) for (let i = 0; i < 17; i++) box(0, 4.2 + i * .54, -88 + i * 1.44, 107, .56, 3.2, 0xc3a185, 0xd9b998);
  for (const side of [-1, 1]) {
    if (near) {
      for (let i = -32; i <= 32; i++) box(side * 52, 6.2, i * 2, 1.3, 4.7, .4, bronze);
      for (let i = 0; i < 19; i++) box(side * 56.4, 5.65, i * 8 - 72, .11, 3.5, .11, WHITE);
    }
    box(side * 54, 9.2, 5, 2.1, .9, 151, lip);
    box(side * 24, 10.6, 82.95, 39, 1.75, .36, glass);
  }
  if (near) for (let i = -26; i <= 26; i++) box(i * 1.87, 6.3, 78, .33, 4.9, 2.1, 0xb9a088);

  // Each half vault fans from a springing point at deck level to a
  // curved ridge. The forward rim hangs well out over the glass curtain.
  function shell(x: number, z: number, w: number, rise: number, reach: number, yaw: number) {
    const start = 13.6, ribs = near ? 19 : 6, courses = near ? 14 : 5;
    const point = (dx: number, y: number, dz: number) => at(x + dx + yaw * dz, y, z + dz);
    for (const side of [-1, 1]) {
      const surface = (i: number, j: number) => {
        const u = i / ribs, v = j / courses;
        const span = (1 - u) * (1 + .59 * u);
        const height = u * (1 + .36 * (1 - u));
        const dx = side * w * span * (1 + .22 * Math.sin(Math.PI * v) * u);
        const y = start + rise * height * (1 - .71 * v * v);
        const dz = reach * (u * (1 - 1.45 * v) - .22 * v * (1 - u));
        return point(dx, y, dz);
      };
      const inner = (i: number, t: number) => {
        const p = surface(i, 0);
        const q = point(0, start, -.1 * reach);
        return p.lerp(q, t);
      };
      const down = (p: Vector3, t: number, f: number) => {
        const d = p.clone().lerp(point(0, start, .65 * reach), f);
        d.y = start + (p.y - start) * t;
        return d;
      };
      for (let i = 0; i < ribs; i++) {
        for (let j = 0; j < courses; j++) {
          const a = surface(i, j), d = surface(i + 1, j);
          const c = surface(i + 1, j + 1), e = surface(i, j + 1);
          const colour = [0xf7f3e5, 0xfffbef, 0xf7f6ef, 0xf9f6eb][j % 4];
          b.tint = 2;
          b.quad(a, d, c, e, colour, new Vector3(side, 1, 0));
          b.tint = 0;
        }
        // Cream fascia, shadowed soffit and narrow dark reveal.
        if (!near) {
          const a = inner(i, .2), d = inner(i + 1, .2);
          b.quad(inner(i, 0), inner(i + 1, 0), d, a, 0xf5ebcf);
          b.quad(a, d, down(d, 0, .32), down(a, 0, .32), glass);
          continue;
        }
        for (const [u, v, colour] of [[0, .075, 0xf5ebcf], [.075, .102, 0xbcae96], [.102, .23, 0xd7c9ae]]) {
          b.quad(inner(i, u), inner(i + 1, u), inner(i + 1, v), inner(i, v), colour);
        }
        const a = inner(i, .23), d = inner(i + 1, .23);
        const m = down(a, .4, .22), n = down(d, .4, .22), p = down(a, 0, .32), q = down(d, 0, .32);
        b.quad(a, d, n, m, i % 4 === 0 ? 0x506769 : glass);
        b.quad(m, n, q, p, i % 3 === 0 ? 0x866857 : 0x554d44);
        bar(a, m, .18, 0xb59774);
        bar(m, p, .16, bronze);
        bar(surface(i, 0), surface(i + 1, 0), .55, WHITE);
      }
    }
  }
  for (const hall of [-1, 1]) {
    const wide = hall === -1;
    const x = wide ? -24 : 23, height = wide ? 53 : 43, w = wide ? 25 : 21;
    const yaw = hall * .047;
    const advance = wide ? 4 : -5;
    shell(x, advance + 6, w, height, -36, yaw);
    shell(x, advance - 19, w - 1, height * .67, -31, yaw);
    shell(x, advance - 42, w - 4, height * .39, -19, yaw);
    shell(x, advance + 5, w, height * .82, 36, yaw);
    shell(x, advance + 28, w - .75, height * .61, 31, yaw);
    shell(x, advance + 47, w - 2, height * .37, 23, yaw);
  }
  shell(41, -45, 10, 15, -18, .12);
  shell(41, -45, 10, 12, 13, .12);
  return b;
}

function light(x: number, z: number, ground: number, h: number, striped = false) {
  const { at, b, bar } = site(x, z, 0);
  const r = Math.min(h * .23, 4.8);
  const top = ground + h;
  const ring = (k: number, y: number, radius: number) => at(Math.sin(tau * k / 24) * radius, y, Math.cos(tau * k / 24) * radius);
  b.cylinder(at(0, ground - 3, 0), r * 1.25, 3.6, 0xafa699, 24);
  for (let k = 0; k < 24; k++) {
    b.quad(ring(k, ground, r), ring(k, top, r * .72), ring(k + 1, top, r * .72), ring(k + 1, ground, r),
      striped && k % 4 < 2 ? 0xc63527 : WHITE);
    bar(ring(k, top + 1.2, r), ring(k + 1, top + 1.2, r), .055, INK);
    if (k % 2 === 0) bar(ring(k, top, r), ring(k, top + 1.2, r), .06, INK);
  }
  b.cylinder(at(0, top - .6, 0), r * .74, .75, WHITE, 24, r * 1.03);
  b.cylinder(at(0, top + .08, 0), r * .61, 1.7, 0x536e71, 16);
  b.cylinder(at(0, top + 1.74, 0), r * .74, 1.32, striped ? 0x53534a : WHITE, 16, .18);
  b.cylinder(at(0, top + 3, 0), .08, .82, INK);
  return b;
}

function fortDenison() {
  const { at, box, b } = site(5150, -1965, 46);
  box(0, 2.3, 0, 24, 6.5, 80, 0xb49775, 0x919064);
  box(-3, 7.2, -8, 16, 5.6, 45, 0xdac09a, STONE);
  for (let i = -5; i <= 5; i++) box(-11, 7.3, -8 + 3.9 * i, .4, 2.1, .95, INK);
  for (const [i, tone] of [0xac9676, 0xb79f7c, 0xbbab96, 0xb59c77].entries()) {
    b.cylinder(at(0, 5.4 + i * 2.6, 30), 10.8 - .4 * i, 2.62, tone, 24, 10.4 - .4 * i);
  }
  b.cylinder(at(0, 15.8, 30), 9.3, 1.4, 0xc5aa89, 24);
  b.cylinder(at(0, 17.1, 30), 1.8, 1.8, WHITE);
  b.cylinder(at(0, 18.9, 30), 1.4, 1.4, INK);
  b.cylinder(at(0, 20.3, 30), 1.55, 1, WHITE, 10, .17);
  b.cylinder(at(0, 10, -26), .1, 15, WHITE);
  return b;
}

function towerEye() {
  const { at, b, bar } = site(3611, -3701, 0);
  b.cylinder(at(0, 52, 0), 6, 222, STONE, 16, 5.2);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    bar(at(23 * Math.sin(a), 70, 23 * Math.cos(a)), at(10 * Math.sin(a), 275, 10 * Math.cos(a)), .55, STONE);
  }
  b.cylinder(at(0, 263, 0), 5.3, 12, 0xad853d, 24, 16);
  for (let i = 0; i < 6; i++) {
    b.cylinder(at(0, 275 + i * 4, 0), 16, 2.3, 0x75582c, 32);
    b.cylinder(at(0, 277.3 + i * 4, 0), 16.2, 1.7, 0xe0b15a, 32);
  }
  b.cylinder(at(0, 299, 0), 15.9, 4.5, 0xc29952, 32, 4);
  b.cylinder(at(0, 303.4, 0), 3, 39, 0xa5a4a2, 12, .74);
  return b;
}


function crane(x: number, north: number, yaw: number) {
  const { at, b, box, bar } = site(x, north, yaw);
  const yellow = 0xc99a52;
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) bar(at(s * 5, 1, f * 5), at(s * 2, 16, 0), .95, RIVET);
    bar(at(s * 2, 17, -11), at(s, 39, 25), .75, yellow);
    bar(at(s * 2, 17, -11), at(s, 34, -2), .52);
    bar(at(s, 34, -2), at(s, 39, 25), .25);
    for (let i = 0; i < 14; i++) {
      const p = (i: number) => at(s * 1.5, 17 + 22 * i / 14 + (i % 2 ? 1.7 : 0), -11 + 36 * i / 14);
      bar(p(i), p(i + 1), .3, yellow);
    }
  }
  box(0, 16, -3, 7, 2, 18, RIVET);
  box(0, 19, 2, 5, 5, 5, yellow, STONE);
  bar(at(0, 39, 25), at(0, 16, 25), .11);
  return b;
}

function gladesville() {
  const { at, box, bar, b } = site(GLADESVILLE.x, GLADESVILLE.z, GLADESVILLE.heading);
  box(0, 45, 0, 25, 2, 582, 0xc7c3b5);
  for (const side of [-1, 1]) {
    for (const x of [side * 3, side * 9]) for (let i = -16; i < 16; i++) {
      const point = (i: number) => at(x, 41 - 41 * (i / 16) ** 2, i * 9.53);
      bar(point(i), point(i + 1), 4.78, 0xc6c3b7, 4.5);
      if (i % 2 === 0 && Math.abs(i) > 2) bar(point(i), at(x, 45, i * 9.53), 1.2, GRANITE, 3.6);
    }
    for (let i = 1; i <= 5; i++) box(0, 21, side * (144 + i * 25), 15, 46, 2.8, GRANITE);
    box(0, 1, side * 154, 23, 6, 7, STONE);
    box(side * 12, 46.5, 0, .5, 1.3, 583, GRANITE);
    box(side * 12, 47.4, 0, .2, .18, 583, STEEL);
    for (let i = -9; i <= 9; i++) {
      bar(at(side * 11.6, 46.5, i * 30), at(side * 11.6, 54, i * 30), .19);
      bar(at(side * 11.6, 54, i * 30), at(side * 9, 55, i * 30), .19);
    }
  }
  return b;
}

function pileLight({ x, z, colour, height: h }: typeof LIGHTS[number]) {
  const { b, at, bar, box } = site(x, z, 0);
  const deck = h * .44;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const start = at(side * 1.65, -2, end * 1.65);
      b.cylinder(start, .24, deck + 2, 0x3b3835);
      bar(start, at(side * 1.65, deck, -end * 1.65), .16, STEEL);
      bar(start, at(-side * 1.65, deck, end * 1.65), .16, STEEL);
      bar(at(side * 2, deck, end * 2), at(side * 2, deck + 1, end * 2), .075, WHITE);
    }
    box(side * 2, deck + 1, 0, .1, .1, 4, WHITE);
    box(0, deck + 1, side * 2, 4, .1, .1, WHITE);
  }
  box(0, deck, 0, 4.5, .42, 4.5, WHITE);
  b.cylinder(at(0, deck, 0), 1.48, h - deck - .85, WHITE, 8, 1.21);
  b.cylinder(at(0, h - 1.23, 0), 1.48, .35, colour, 8);
  b.cylinder(at(0, h - .88, 0), 1.02, 1.68, 0x88adbc, 8);
  b.cylinder(at(0, h + .8, 0), 1.48, 1.16, colour, 8, .16);
  b.cylinder(at(0, h + 1.94, 0), .07, .87, STEEL);
  return b;
}

// These two sites share a finish. On these uninstanced meshes the spare
// tint channel selects untreated paint, dressed granite or glazed tile.
function landmarkFinish(light: Lighting) {
  return sceneryShader(new MeshLambertMaterial({ side: DoubleSide, vertexColors: true }), "landmarks", shader => {
    shader.uniforms.sunward = { value: light.direction };
    const v = "varying vec4 facing; varying float glaze;\n";
    shader.vertexShader = v + "attribute float tint; uniform vec3 sunward;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
        vec3 eye = (modelMatrix * vec4(position, 1.)).xyz - cameraPosition;
        facing = vec4(dot(position.xz, vec2(-normal.z, normal.x)), position.y, position.z, tint);
        glaze = max(0., dot(reflect(normalize(eye), normal), sunward));`);
    shader.fragmentShader = v + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      if (facing.w > 1.5) {
        // Pale chevrons in the large ribs catch a different amount of
        // light on gloss and satin clay. Fade the joints before aliasing.
        vec2 tile = vec2(facing.x + .47 * facing.y, facing.z - .6 * facing.y);
        float stripe = tile.y + abs(fract(tile.x * .19) - .5) * 4.;
        float shine = .5 + .5 * cos(2.3 * stripe) * (1. - smoothstep(.38, 1.4, fwidth(stripe)));
        diffuseColor.rgb *= .9 + .08 * shine;
        totalEmissiveRadiance += vec3(1.,.89,.68) * pow(glaze, 26.) * (.23 + .74 * shine);
      } else if (facing.w > .5) {
        vec2 bond = facing.xy / vec2(1.88,.85);
        vec2 footprint = max(vec2(.005), fwidth(bond));
        bond.x += .5 * mod(floor(bond.y), 2.);
        vec2 block = floor(bond);
        float fleck = fract(sin(dot(block, vec2(3.61, 11.73))) * 1431.);
        vec2 edge = abs(fract(bond) - .5);
        vec2 joint = smoothstep(.465 - .46 * footprint, .465 + .46 * footprint, edge);
        float mortar = max(joint.x, joint.y);
        float coverage = 1. - smoothstep(.45, 1.6, max(footprint.x, footprint.y));
        float weather = sin(facing.x * .69) * sin(facing.x * 1.37 + facing.y * .11);
        float damp = 1. - smoothstep(.9, 2.43, facing.y + .24 * weather);
        diffuseColor.rgb *= .968 + .049 * weather + coverage * (.24 * (fleck - .5) - .34 * mortar);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.29,.38,.32), damp);
      }`);
  });
}

export function landmarks(chart: HarbourChart, lighting: Lighting) {
  const group = new Group();
  const material = sceneryMaterial({ doubleSided: true });
  const add = (name: string, builder: MeshBuilder) => {
    const mesh = new Mesh(builder.build(), material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  };
  const finish = landmarkFinish(lighting);
  add("Harbour Bridge", harbourBridge()).material = finish;
  const opera = add("Opera House", operaHouse(false));
  opera.material = finish;
  const outerShells = opera.geometry;
  const fullShells = operaHouse(true).build();
  add("Circular Quay", circularQuay());
  add("Manly Wharf", manlyWharf());
  add("Fort Denison", fortDenison());
  add("Sydney Tower", towerEye());
  const wheel = bigWheel(), railway = northShoreLine();
  group.add(wheel.group, railway.train);
  add("Gladesville Bridge", gladesville());
  for (const span of CROSSINGS) {
    if (span !== HARBOUR && span !== GLADESVILLE) add(span.name, spanModel(span));
  }
  const spit = openingLeaf(material);
  group.add(spit.group);
  add("Hornby Light", light(10276, 412, 10, 9, true));
  add("Macquarie Light", light(10660, -1858, chart.elevation(10660, -1858), 23));
  for (const [x, z, height] of [[8475, 2173, 8], [7071, 2796, 8], [9619, -1371, 9], [9528, -2334, 13]]) {
    add("Harbour light", light(x, z, Math.max(0, chart.elevation(x, z) - 2), height));
  }
  for (const beacon of LIGHTS) add(beacon.name + " light", pileLight(beacon));
  for (const [x, z, a] of [[347, -1000, 31], [275, -1315, 152], [198, -1250, 185], [5425, -2334, 353]]) {
    add("Dockyard crane", crane(x, z, a));
  }
  return { group, update(at: Point, time?: number) {
    wheel.update(at, time ?? 0);
    if (time === undefined) railway.train.visible = false;
    else railway.update(at, time);
    spit.update(at);
    // The vaults still meet at the same springing points at a distance.
    const near = (at.x - 4185) ** 2 + (at.z + 2212) ** 2 < 850 ** 2;
    opera.geometry = near ? fullShells : outerShells;
  } };
}
